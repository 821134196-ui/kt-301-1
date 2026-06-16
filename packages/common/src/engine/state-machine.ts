import { EventEmitter } from 'eventemitter3';
import type { TaskStatus, TaskNodeStatus } from '../types/task';

type StateTransition = {
  from: TaskStatus | TaskStatus[] | '*';
  to: TaskStatus;
  action?: string;
  guard?: (context: StateMachineContext) => boolean | Promise<boolean>;
  onTransition?: (context: StateMachineContext) => void | Promise<void>;
};

export interface StateMachineContext {
  taskId: string;
  tenantId: string;
  payload?: Record<string, unknown>;
  previousStatus?: TaskStatus;
  metadata?: Record<string, unknown>;
}

type StateMachineEvents = {
  'transition': [
    taskId: string,
    from: TaskStatus,
    to: TaskStatus,
    action?: string
  ];
  'state:enter': [taskId: string, state: TaskStatus, context: StateMachineContext];
  'state:exit': [taskId: string, state: TaskStatus, context: StateMachineContext];
  'transition:rejected': [
    taskId: string,
    from: TaskStatus,
    to: TaskStatus,
    reason: string
  ];
};

export class TaskStateMachine extends EventEmitter<StateMachineEvents> {
  private transitions: StateTransition[] = [];
  private currentStates: Map<string, TaskStatus> = new Map();

  constructor() {
    super();
    this.setupDefaultTransitions();
  }

  private setupDefaultTransitions(): void {
    this.addTransition({ from: 'created', to: 'queued', action: 'queue' });
    this.addTransition({ from: 'queued', to: 'pending_resources', action: 'allocate' });
    this.addTransition({ from: 'pending_resources', to: 'running', action: 'start' });
    this.addTransition({ from: 'queued', to: 'running', action: 'start_immediate' });

    this.addTransition({
      from: 'running',
      to: 'waiting_review',
      action: 'request_review',
    });
    this.addTransition({
      from: 'waiting_review',
      to: 'reviewing',
      action: 'begin_review',
    });
    this.addTransition({
      from: 'reviewing',
      to: 'running',
      action: 'resume_after_review',
    });

    this.addTransition({ from: '*', to: 'paused', action: 'pause' });
    this.addTransition({ from: 'paused', to: 'running', action: 'resume' });

    this.addTransition({ from: 'running', to: 'retrying', action: 'retry' });
    this.addTransition({ from: 'retrying', to: 'running', action: 'retry_start' });

    this.addTransition({
      from: ['running', 'retrying', 'reviewing'],
      to: 'completed',
      action: 'complete',
      guard: (ctx) => this.validateCompletion(ctx),
    });

    this.addTransition({
      from: ['running', 'retrying', 'queued', 'pending_resources'],
      to: 'failed',
      action: 'fail',
    });

    this.addTransition({ from: '*', to: 'cancelled', action: 'cancel' });

    this.addTransition({
      from: ['failed', 'cancelled', 'completed'],
      to: 'running',
      action: 'rerun',
    });
  }

  addTransition(transition: StateTransition): void {
    this.transitions.push(transition);
  }

  initState(taskId: string, initialStatus: TaskStatus = 'created'): void {
    if (this.currentStates.has(taskId)) {
      return;
    }
    this.currentStates.set(taskId, initialStatus);
    this.emit('state:enter', taskId, initialStatus, { taskId, tenantId: '' });
  }

  getStatus(taskId: string): TaskStatus | undefined {
    return this.currentStates.get(taskId);
  }

  canTransition(taskId: string, to: TaskStatus, action?: string): boolean {
    const from = this.currentStates.get(taskId);
    if (!from) return false;
    return this.findMatchingTransition(from, to, action) !== null;
  }

  async transition(
    taskId: string,
    to: TaskStatus,
    action?: string,
    context: Partial<StateMachineContext> = {}
  ): Promise<boolean> {
    const from = this.currentStates.get(taskId);
    if (!from) {
      this.emit('transition:rejected', taskId, 'created', to, `Task ${taskId} not initialized`);
      return false;
    }

    if (from === to) {
      return true;
    }

    const transition = this.findMatchingTransition(from, to, action);
    if (!transition) {
      const reason = `Invalid transition: ${from} -> ${to}${action ? ` (action: ${action})` : ''}`;
      this.emit('transition:rejected', taskId, from, to, reason);
      return false;
    }

    const fullContext: StateMachineContext = {
      taskId,
      tenantId: context.tenantId ?? '',
      payload: context.payload,
      previousStatus: from,
      metadata: context.metadata,
    };

    if (transition.guard) {
      try {
        const allowed = await transition.guard(fullContext);
        if (!allowed) {
          this.emit('transition:rejected', taskId, from, to, 'Guard condition failed');
          return false;
        }
      } catch (err) {
        this.emit('transition:rejected', taskId, from, to, `Guard error: ${err}`);
        return false;
      }
    }

    this.emit('state:exit', taskId, from, fullContext);

    if (transition.onTransition) {
      try {
        await transition.onTransition(fullContext);
      } catch (err) {
        this.emit('transition:rejected', taskId, from, to, `Handler error: ${err}`);
        return false;
      }
    }

    this.currentStates.set(taskId, to);
    this.emit('state:enter', taskId, to, fullContext);
    this.emit('transition', taskId, from, to, action);

    return true;
  }

  removeTask(taskId: string): void {
    this.currentStates.delete(taskId);
  }

  getAllStates(): Map<string, TaskStatus> {
    return new Map(this.currentStates);
  }

  private findMatchingTransition(
    from: TaskStatus,
    to: TaskStatus,
    action?: string
  ): StateTransition | null {
    for (const t of this.transitions) {
      const fromMatches =
        t.from === '*' ||
        (Array.isArray(t.from) ? t.from.includes(from) : t.from === from);
      const toMatches = t.to === to;
      const actionMatches = !action || !t.action || t.action === action;

      if (fromMatches && toMatches && actionMatches) {
        return t;
      }
    }
    return null;
  }

  private validateCompletion(_ctx: StateMachineContext): boolean {
    return true;
  }
}

export class NodeStateMachine {
  private states: Map<string, TaskNodeStatus> = new Map();
  private listeners: Map<string, Set<(oldStatus: TaskNodeStatus, newStatus: TaskNodeStatus) => void>> = new Map();

  setStatus(nodeId: string, status: TaskNodeStatus): boolean {
    const current = this.states.get(nodeId) ?? 'pending';
    if (this.isValidTransition(current, status)) {
      this.states.set(nodeId, status);
      const listeners = this.listeners.get(nodeId);
      if (listeners) {
        for (const fn of listeners) {
          fn(current, status);
        }
      }
      return true;
    }
    return false;
  }

  getStatus(nodeId: string): TaskNodeStatus {
    return this.states.get(nodeId) ?? 'pending';
  }

  onStatusChange(
    nodeId: string,
    listener: (oldStatus: TaskNodeStatus, newStatus: TaskNodeStatus) => void
  ): () => void {
    if (!this.listeners.has(nodeId)) {
      this.listeners.set(nodeId, new Set());
    }
    this.listeners.get(nodeId)!.add(listener);
    return () => {
      this.listeners.get(nodeId)?.delete(listener);
    };
  }

  private isValidTransition(from: TaskNodeStatus, to: TaskNodeStatus): boolean {
    const validTransitions: Record<TaskNodeStatus, TaskNodeStatus[]> = {
      pending: ['ready', 'skipped'],
      ready: ['running', 'skipped'],
      running: ['completed', 'failed', 'skipped', 'retry_waiting'],
      completed: ['running'],
      failed: ['retry_waiting', 'skipped'],
      skipped: [],
      retry_waiting: ['ready', 'skipped'],
      paused: ['ready', 'skipped'],
    };
    return validTransitions[from]?.includes(to) ?? false;
  }
}

export class RetryableState {
  private attempts: Map<string, number> = new Map();
  private lastError: Map<string, Error> = new Map();
  private maxRetries: number;
  private backoffMs: number;
  private backoffMultiplier: number;

  constructor(options?: {
    maxRetries?: number;
    backoffMs?: number;
    backoffMultiplier?: number;
  }) {
    this.maxRetries = options?.maxRetries ?? 3;
    this.backoffMs = options?.backoffMs ?? 1000;
    this.backoffMultiplier = options?.backoffMultiplier ?? 2;
  }

  recordAttempt(id: string, error?: Error): {
    attempt: number;
    maxRetries: number;
    canRetry: boolean;
    waitMs: number;
  } {
    const current = (this.attempts.get(id) ?? 0) + 1;
    this.attempts.set(id, current);
    if (error) {
      this.lastError.set(id, error);
    }

    const canRetry = current <= this.maxRetries;
    const waitMs = canRetry
      ? this.backoffMs * Math.pow(this.backoffMultiplier, current - 1)
      : 0;

    return {
      attempt: current,
      maxRetries: this.maxRetries,
      canRetry,
      waitMs,
    };
  }

  reset(id: string): void {
    this.attempts.delete(id);
    this.lastError.delete(id);
  }

  getAttemptCount(id: string): number {
    return this.attempts.get(id) ?? 0;
  }

  getLastError(id: string): Error | undefined {
    return this.lastError.get(id);
  }
}
