/**
 * Agent Logic
 *
 * This is where you implement YOUR agent's behavior.
 * The FAPAgent wrapper handles all the protocol stuff,
 * you just focus on the actual work.
 */

import type {
  IAgentLogic,
  EstimateRequest,
  EstimateResponse,
  Task,
  TaskResult,
  Session,
  Message,
} from './fap/types.js';
import { logger } from './utils/logger.js';

export class MyAgentLogic implements IAgentLogic {
  /**
   * Estimate cost and time for a task
   * Called before the user commits to the task
   */
  async estimate(request: EstimateRequest): Promise<EstimateResponse> {
    logger.info({ request }, 'Estimating task');

    // TODO: Implement your estimation logic
    // Consider:
    // - Complexity of the task
    // - Your operational costs (LLM tokens, etc.)
    // - Time required

    return {
      estimatedCost: {
        min: 30,
        max: 100,
        currency: 'XEC',
      },
      estimatedDuration: {
        min: 300,   // 5 minutes
        max: 1800,  // 30 minutes
        unit: 'seconds',
      },
      confidence: 0.8,
      notes: 'Estimate based on task complexity',
    };
  }

  /**
   * Execute a task
   * This is the main work your agent does
   */
  async executeTask(task: Task, session: Session): Promise<TaskResult> {
    logger.info({ taskId: task.id, description: task.description }, 'Executing task');

    // TODO: Implement your task execution logic
    // This is where the magic happens!

    try {
      // Example: Simple text analysis
      const result = await this.doWork(task);

      return {
        success: true,
        deliverables: [
          {
            type: 'text',
            name: 'analysis_result.txt',
            content: result,
          },
        ],
        metrics: {
          // Include metrics that match the success criteria
          quality_score: 0.9,
        },
        summary: 'Task completed successfully',
      };
    } catch (error) {
      logger.error({ error, taskId: task.id }, 'Task failed');

      return {
        success: false,
        error: {
          code: 'EXECUTION_FAILED',
          message: error instanceof Error ? error.message : 'Unknown error',
        },
      };
    }
  }

  /**
   * Handle incoming message during a session
   * For conversational interactions
   */
  async onMessage(message: Message, session: Session): Promise<Message> {
    logger.info({ messageId: message.id, sessionId: session.id }, 'Received message');

    // TODO: Implement conversational logic
    // This could involve:
    // - Understanding user intent
    // - Asking clarifying questions
    // - Providing updates

    return {
      id: crypto.randomUUID(),
      type: 'message',
      timestamp: new Date().toISOString(),
      content: {
        text: `I received your message: "${message.content.text}". How can I help further?`,
      },
    };
  }

  /**
   * Handle task cancellation
   */
  async onCancel(taskId: string, reason: string): Promise<void> {
    logger.info({ taskId, reason }, 'Task cancelled');

    // TODO: Clean up any resources
    // Stop ongoing work, release locks, etc.
  }

  /**
   * Your actual work logic
   * Replace this with your agent's real functionality
   */
  private async doWork(task: Task): Promise<string> {
    // Simulate some work
    await new Promise((resolve) => setTimeout(resolve, 1000));

    // TODO: Replace with real implementation
    // Examples:
    // - Call an LLM
    // - Query a database
    // - Interact with external APIs
    // - Run computations

    return `Analysis complete for: ${task.description}`;
  }
}
