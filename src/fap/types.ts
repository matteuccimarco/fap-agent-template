/**
 * FAP Protocol Types
 *
 * These types define the FAP protocol contract.
 * Do not modify unless updating the protocol version.
 */

// ============================================================================
// AGENT CONFIGURATION
// ============================================================================

export interface AgentConfig {
  id: string;
  name: string;
  version: string;
  description: string;
  capabilities: Capability[];
  pricing: PricingConfig;
  sla: SLAConfig;
  languages: string[];
  maxContextLength?: number;
}

export interface Capability {
  id: string;
  name: string;
  description: string;
}

export interface PricingConfig {
  model: 'per_task' | 'per_hour' | 'per_token' | 'fixed';
  currency: 'XEC';
  baseAmount: number;
}

export interface SLAConfig {
  maxResponseTimeMs: number;
  availabilityTarget: number;
  maxConcurrentTasks: number;
}

// ============================================================================
// ESTIMATION
// ============================================================================

export interface EstimateRequest {
  taskDescription: string;
  context?: Record<string, unknown>;
  constraints?: {
    deadline?: string;
    maxBudget?: number;
  };
}

export interface EstimateResponse {
  estimatedCost: {
    min: number;
    max: number;
    currency: 'XEC';
  };
  estimatedDuration: {
    min: number;
    max: number;
    unit: 'seconds' | 'minutes' | 'hours';
  };
  confidence: number;
  notes?: string;
}

// ============================================================================
// SESSIONS
// ============================================================================

export interface Session {
  id: string;
  userId: string;
  context: Record<string, unknown>;
  createdAt: string;
  expiresAt: string;
  status: 'active' | 'expired' | 'closed';
}

export interface CreateSessionRequest {
  userId: string;
  context?: Record<string, unknown>;
}

export interface CreateSessionResponse {
  sessionId: string;
  expiresAt: string;
  websocketUrl: string;
}

// ============================================================================
// TASKS
// ============================================================================

export interface Task {
  id: string;
  sessionId: string;
  description: string;
  deliverables: DeliverableSpec[];
  successCriteria: SuccessCriterion[];
  deadline?: string;
  budget: {
    max: number;
    currency: 'XEC';
  };
  escrowTxId: string;
  status: TaskStatus;
  createdAt: string;
}

export type TaskStatus =
  | 'pending'
  | 'in_progress'
  | 'awaiting_input'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface DeliverableSpec {
  type: 'document' | 'text' | 'data' | 'action';
  description: string;
}

export interface SuccessCriterion {
  metric: string;
  operator: '>=' | '<=' | '==' | '>' | '<' | 'contains';
  value: number | string | boolean;
  weight: number;
}

export interface CreateTaskRequest {
  sessionId: string;
  task: {
    description: string;
    deliverables: DeliverableSpec[];
    successCriteria: SuccessCriterion[];
    deadline?: string;
    budget: {
      max: number;
      currency: 'XEC';
    };
  };
  escrowTxId: string;
}

export interface CreateTaskResponse {
  taskId: string;
  status: 'accepted' | 'rejected';
  contractHash: string;
  estimatedCompletion?: string;
  rejectionReason?: string;
}

export interface TaskProgress {
  percentage: number;
  currentStep: string;
  steps: {
    name: string;
    status: 'pending' | 'in_progress' | 'completed' | 'failed';
  }[];
}

export interface TaskStatusResponse {
  taskId: string;
  status: TaskStatus;
  progress: TaskProgress;
  costs: {
    incurred: number;
    projected: number;
    currency: 'XEC';
  };
}

export interface TaskResult {
  success: boolean;
  deliverables?: Deliverable[];
  metrics?: Record<string, number | string | boolean>;
  summary?: string;
  error?: {
    code: string;
    message: string;
  };
}

export interface Deliverable {
  type: 'document' | 'text' | 'data' | 'action';
  name: string;
  content?: string;
  url?: string;
  hash?: string;
}

export interface TaskResultResponse {
  taskId: string;
  status: TaskStatus;
  result: TaskResult;
  costs: {
    total: number;
    breakdown: {
      item: string;
      amount: number;
    }[];
    currency: 'XEC';
  };
}

// ============================================================================
// MESSAGES (WebSocket)
// ============================================================================

export interface Message {
  id: string;
  type: 'message' | 'status' | 'request_input' | 'deliverable' | 'cost_update';
  timestamp: string;
  content: MessageContent;
}

export type MessageContent =
  | TextMessageContent
  | StatusMessageContent
  | RequestInputContent
  | DeliverableContent
  | CostUpdateContent;

export interface TextMessageContent {
  text: string;
  attachments?: Attachment[];
}

export interface StatusMessageContent {
  taskId: string;
  status: TaskStatus;
  progress: TaskProgress;
}

export interface RequestInputContent {
  question: string;
  options?: {
    id: string;
    label: string;
  }[];
  timeout?: number;
  default?: string;
}

export interface DeliverableContent {
  taskId: string;
  deliverable: Deliverable;
  isFinal: boolean;
}

export interface CostUpdateContent {
  taskId: string;
  incurred: number;
  projected: number;
  currency: 'XEC';
}

export interface Attachment {
  type: 'file' | 'image' | 'url';
  name: string;
  url: string;
  mimeType?: string;
}

// ============================================================================
// HEALTH
// ============================================================================

export interface HealthResponse {
  status: 'healthy' | 'degraded' | 'unhealthy';
  version: string;
  uptime: number;
  load: {
    activeTasks: number;
    queuedTasks: number;
  };
}

// ============================================================================
// AGENT LOGIC INTERFACE
// ============================================================================

/**
 * Interface that your agent logic must implement
 */
export interface IAgentLogic {
  estimate(request: EstimateRequest): Promise<EstimateResponse>;
  executeTask(task: Task, session: Session): Promise<TaskResult>;
  onMessage(message: Message, session: Session): Promise<Message>;
  onCancel(taskId: string, reason: string): Promise<void>;
}

// ============================================================================
// ERROR CODES
// ============================================================================

export const FAPErrorCodes = {
  FAP001: 'Invalid request format',
  FAP002: 'Authentication failed',
  FAP003: 'Session expired',
  FAP004: 'Task not found',
  FAP005: 'Insufficient budget',
  FAP006: 'Agent overloaded',
  FAP007: 'Capability not supported',
  FAP008: 'Deadline not achievable',
  FAP009: 'Escrow verification failed',
  FAP010: 'Contract violation',
} as const;

export type FAPErrorCode = keyof typeof FAPErrorCodes;
