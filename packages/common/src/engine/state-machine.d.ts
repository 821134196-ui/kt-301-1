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
export declare class TaskStateMachine extends EventEmitter<StateMachineEvents> {
    private transitions;
    private currentStates;
    constructor();
    private setupDefaultTransitions;
    addTransition(transition: StateTransition): void;
    initState(taskId: string, initialStatus?: TaskStatus): void;
    getStatus(taskId: string): TaskStatus | undefined;
    canTransition(taskId: string, to: TaskStatus, action?: string): boolean;
    transition(taskId: string, to: TaskStatus, action?: string, context?: Partial<StateMachineContext>): Promise<boolean>;
    removeTask(taskId: string): void;
    getAllStates(): Map<string, TaskStatus>;
    private findMatchingTransition;
    private validateCompletion;
}
export declare class NodeStateMachine {
    private states;
    private listeners;
    setStatus(nodeId: string, status: TaskNodeStatus): boolean;
    getStatus(nodeId: string): TaskNodeStatus;
    onStatusChange(nodeId: string, listener: (oldStatus: TaskNodeStatus, newStatus: TaskNodeStatus) => void): () => void;
    private isValidTransition;
}
export declare class RetryableState {
    private attempts;
    private lastError;
    private maxRetries;
    private backoffMs;
    private backoffMultiplier;
    constructor(options?: {
        maxRetries?: number;
        backoffMs?: number;
        backoffMultiplier?: number;
    });
    recordAttempt(id: string, error?: Error): {
        attempt: number;
        maxRetries: number;
        canRetry: boolean;
        waitMs: number;
    };
    reset(id: string): void;
    getAttemptCount(id: string): number;
    getLastError(id: string): Error | undefined;
}
export {};
