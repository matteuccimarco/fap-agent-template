/**
 * FAP Agent
 *
 * This class handles all FAP protocol compliance.
 * It wraps your agent logic and exposes the required endpoints.
 */

import { Router, json } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type { Server } from 'http';
import crypto from 'crypto';
import type {
  AgentConfig,
  IAgentLogic,
  Session,
  Task,
  Message,
  HealthResponse,
  CreateSessionRequest,
  CreateSessionResponse,
  CreateTaskRequest,
  CreateTaskResponse,
  TaskStatusResponse,
  TaskResultResponse,
  EstimateRequest,
  TaskStatus,
} from './types.js';
import { logger } from '../utils/logger.js';

interface FAPAgentOptions {
  config: AgentConfig;
  logic: IAgentLogic;
  server: Server;
}

export class FAPAgent {
  public readonly router: Router;
  private readonly config: AgentConfig;
  private readonly logic: IAgentLogic;
  private readonly wss: WebSocketServer;

  // In-memory stores (replace with DB in production)
  private sessions: Map<string, Session> = new Map();
  private tasks: Map<string, Task> = new Map();
  private taskResults: Map<string, TaskResultResponse> = new Map();
  private sessionSockets: Map<string, Set<WebSocket>> = new Map();

  private startTime: number = Date.now();
  private activeTasks: number = 0;

  constructor(options: FAPAgentOptions) {
    this.config = options.config;
    this.logic = options.logic;
    this.router = Router();
    this.wss = new WebSocketServer({ server: options.server, path: '/fap/v1/ws' });

    this.setupRoutes();
    this.setupWebSocket();
  }

  private setupRoutes(): void {
    this.router.use(json());

    // Middleware: Verify FRUX signature (in production)
    this.router.use((req, res, next) => {
      // TODO: Implement signature verification
      // const signature = req.headers['x-fap-signature'];
      // if (!this.verifySignature(req.body, signature)) {
      //   return res.status(401).json({ error: 'FAP002', message: 'Authentication failed' });
      // }
      next();
    });

    // Health check
    this.router.get('/health', (req, res) => {
      const health: HealthResponse = {
        status: this.activeTasks < this.config.sla.maxConcurrentTasks ? 'healthy' : 'degraded',
        version: this.config.version,
        uptime: Math.floor((Date.now() - this.startTime) / 1000),
        load: {
          activeTasks: this.activeTasks,
          queuedTasks: 0,
        },
      };
      res.json(health);
    });

    // Capabilities
    this.router.get('/capabilities', (req, res) => {
      res.json({
        capabilities: this.config.capabilities,
        languages: this.config.languages,
        maxContextLength: this.config.maxContextLength,
      });
    });

    // Estimate
    this.router.post('/estimate', async (req, res) => {
      try {
        const request: EstimateRequest = req.body;
        const estimate = await this.logic.estimate(request);
        res.json(estimate);
      } catch (error) {
        logger.error({ error }, 'Estimate failed');
        res.status(500).json({ error: 'FAP001', message: 'Estimation failed' });
      }
    });

    // Create session
    this.router.post('/sessions', (req, res) => {
      try {
        const request: CreateSessionRequest = req.body;
        const session = this.createSession(request);

        const response: CreateSessionResponse = {
          sessionId: session.id,
          expiresAt: session.expiresAt,
          websocketUrl: `/fap/v1/ws?sessionId=${session.id}`,
        };

        res.status(201).json(response);
      } catch (error) {
        logger.error({ error }, 'Session creation failed');
        res.status(500).json({ error: 'FAP001', message: 'Session creation failed' });
      }
    });

    // Get session
    this.router.get('/sessions/:sessionId', (req, res) => {
      const session = this.sessions.get(req.params.sessionId);
      if (!session) {
        return res.status(404).json({ error: 'FAP003', message: 'Session not found' });
      }
      res.json(session);
    });

    // Create task
    this.router.post('/tasks', async (req, res) => {
      try {
        const request: CreateTaskRequest = req.body;

        // Verify session
        const session = this.sessions.get(request.sessionId);
        if (!session || session.status !== 'active') {
          return res.status(400).json({ error: 'FAP003', message: 'Session expired or invalid' });
        }

        // Check capacity
        if (this.activeTasks >= this.config.sla.maxConcurrentTasks) {
          return res.status(503).json({ error: 'FAP006', message: 'Agent overloaded' });
        }

        // Create task
        const task = this.createTask(request, session);
        const response: CreateTaskResponse = {
          taskId: task.id,
          status: 'accepted',
          contractHash: this.hashContract(task),
          estimatedCompletion: this.estimateCompletion(task),
        };

        res.status(202).json(response);

        // Execute task asynchronously
        this.executeTaskAsync(task, session);
      } catch (error) {
        logger.error({ error }, 'Task creation failed');
        res.status(500).json({ error: 'FAP001', message: 'Task creation failed' });
      }
    });

    // Get task status
    this.router.get('/tasks/:taskId', (req, res) => {
      const task = this.tasks.get(req.params.taskId);
      if (!task) {
        return res.status(404).json({ error: 'FAP004', message: 'Task not found' });
      }

      const response: TaskStatusResponse = {
        taskId: task.id,
        status: task.status,
        progress: this.getTaskProgress(task),
        costs: {
          incurred: 0, // TODO: Track actual costs
          projected: task.budget.max,
          currency: 'XEC',
        },
      };

      res.json(response);
    });

    // Get task result
    this.router.get('/tasks/:taskId/result', (req, res) => {
      const result = this.taskResults.get(req.params.taskId);
      if (!result) {
        const task = this.tasks.get(req.params.taskId);
        if (!task) {
          return res.status(404).json({ error: 'FAP004', message: 'Task not found' });
        }
        return res.status(400).json({ error: 'FAP001', message: 'Task not completed yet' });
      }

      res.json(result);
    });

    // Cancel task
    this.router.post('/tasks/:taskId/cancel', async (req, res) => {
      const task = this.tasks.get(req.params.taskId);
      if (!task) {
        return res.status(404).json({ error: 'FAP004', message: 'Task not found' });
      }

      const { reason } = req.body;
      await this.logic.onCancel(task.id, reason);

      task.status = 'cancelled';
      this.activeTasks = Math.max(0, this.activeTasks - 1);

      res.json({
        taskId: task.id,
        status: 'cancelled',
        refund: {
          eligible: task.status === 'pending',
          amount: task.status === 'pending' ? task.budget.max : 0,
          reason: task.status === 'pending' ? 'Task not started' : 'Partial work done',
        },
      });
    });
  }

  private setupWebSocket(): void {
    this.wss.on('connection', (ws, req) => {
      const url = new URL(req.url || '', `http://${req.headers.host}`);
      const sessionId = url.searchParams.get('sessionId');

      if (!sessionId) {
        ws.close(4001, 'Session ID required');
        return;
      }

      const session = this.sessions.get(sessionId);
      if (!session || session.status !== 'active') {
        ws.close(4003, 'Invalid or expired session');
        return;
      }

      // Track socket for this session
      if (!this.sessionSockets.has(sessionId)) {
        this.sessionSockets.set(sessionId, new Set());
      }
      this.sessionSockets.get(sessionId)!.add(ws);

      logger.info({ sessionId }, 'WebSocket connected');

      ws.on('message', async (data) => {
        try {
          const message: Message = JSON.parse(data.toString());
          const response = await this.logic.onMessage(message, session);
          ws.send(JSON.stringify(response));
        } catch (error) {
          logger.error({ error }, 'WebSocket message handling failed');
          ws.send(
            JSON.stringify({
              type: 'error',
              content: { code: 'FAP001', message: 'Invalid message format' },
            })
          );
        }
      });

      ws.on('close', () => {
        this.sessionSockets.get(sessionId)?.delete(ws);
        logger.info({ sessionId }, 'WebSocket disconnected');
      });
    });
  }

  private createSession(request: CreateSessionRequest): Session {
    const session: Session = {
      id: crypto.randomUUID(),
      userId: request.userId,
      context: request.context || {},
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), // 24 hours
      status: 'active',
    };

    this.sessions.set(session.id, session);
    return session;
  }

  private createTask(request: CreateTaskRequest, session: Session): Task {
    const task: Task = {
      id: crypto.randomUUID(),
      sessionId: request.sessionId,
      description: request.task.description,
      deliverables: request.task.deliverables,
      successCriteria: request.task.successCriteria,
      deadline: request.task.deadline,
      budget: request.task.budget,
      escrowTxId: request.escrowTxId,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    this.tasks.set(task.id, task);
    this.activeTasks++;
    return task;
  }

  private async executeTaskAsync(task: Task, session: Session): Promise<void> {
    try {
      task.status = 'in_progress';
      this.broadcastToSession(session.id, {
        type: 'status',
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        content: {
          taskId: task.id,
          status: 'in_progress',
          progress: this.getTaskProgress(task),
        },
      });

      const result = await this.logic.executeTask(task, session);

      task.status = result.success ? 'completed' : 'failed';

      const taskResult: TaskResultResponse = {
        taskId: task.id,
        status: task.status,
        result,
        costs: {
          total: task.budget.max * 0.5, // TODO: Calculate actual costs
          breakdown: [
            { item: 'Execution', amount: task.budget.max * 0.5 },
          ],
          currency: 'XEC',
        },
      };

      this.taskResults.set(task.id, taskResult);

      // Broadcast completion
      this.broadcastToSession(session.id, {
        type: 'status',
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        content: {
          taskId: task.id,
          status: task.status,
          progress: this.getTaskProgress(task),
        },
      });

      if (result.deliverables) {
        for (const deliverable of result.deliverables) {
          this.broadcastToSession(session.id, {
            type: 'deliverable',
            id: crypto.randomUUID(),
            timestamp: new Date().toISOString(),
            content: {
              taskId: task.id,
              deliverable,
              isFinal: true,
            },
          });
        }
      }
    } catch (error) {
      logger.error({ error, taskId: task.id }, 'Task execution failed');
      task.status = 'failed';
    } finally {
      this.activeTasks = Math.max(0, this.activeTasks - 1);
    }
  }

  private broadcastToSession(sessionId: string, message: Message): void {
    const sockets = this.sessionSockets.get(sessionId);
    if (sockets) {
      const data = JSON.stringify(message);
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(data);
        }
      }
    }
  }

  private getTaskProgress(task: Task): TaskStatusResponse['progress'] {
    const statusMap: Record<TaskStatus, number> = {
      pending: 0,
      in_progress: 50,
      awaiting_input: 50,
      completed: 100,
      failed: 100,
      cancelled: 100,
    };

    return {
      percentage: statusMap[task.status],
      currentStep: task.status,
      steps: [
        { name: 'Received', status: 'completed' },
        { name: 'Processing', status: task.status === 'pending' ? 'pending' : 'completed' },
        {
          name: 'Completed',
          status: task.status === 'completed' ? 'completed' : 'pending',
        },
      ],
    };
  }

  private hashContract(task: Task): string {
    const data = JSON.stringify({
      description: task.description,
      deliverables: task.deliverables,
      successCriteria: task.successCriteria,
      budget: task.budget,
    });
    return `sha256:${crypto.createHash('sha256').update(data).digest('hex')}`;
  }

  private estimateCompletion(task: Task): string {
    // Default: 1 hour from now
    return new Date(Date.now() + 60 * 60 * 1000).toISOString();
  }
}
