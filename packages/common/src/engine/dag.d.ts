import { EventEmitter } from 'eventemitter3';
import type { TaskDAG, DAGNode, DAGEdge, TaskNodeStatus, TaskNodeType, TaskError } from '../types/task';
export interface DAGExecutionOptions {
    maxParallelism?: number;
    nodeTimeoutMs?: number;
    defaultMaxRetries?: number;
}
export type DAGNodeHandler = (node: DAGNode, context: DAGExecutionContext) => Promise<Record<string, unknown>>;
export interface DAGExecutionContext {
    taskId: string;
    tenantId: string;
    userId: string;
    nodeResults: Map<string, Record<string, unknown>>;
    globalState: Record<string, unknown>;
    setNodeResult: (nodeId: string, result: Record<string, unknown>) => void;
    emitProgress: (nodeId: string, percent: number, message?: string) => void;
    log: (level: 'info' | 'warn' | 'error', message: string, ...args: unknown[]) => void;
}
type DAGEngineEvents = {
    'node:status-change': [nodeId: string, oldStatus: TaskNodeStatus, newStatus: TaskNodeStatus];
    'node:start': [node: DAGNode];
    'node:complete': [node: DAGNode, result: Record<string, unknown>];
    'node:fail': [node: DAGNode, error: TaskError];
    'node:retry': [node: DAGNode, retryCount: number];
    'progress': [nodeId: string, percent: number, message?: string];
    'dag:complete': [taskId: string, results: Map<string, Record<string, unknown>>];
    'dag:fail': [taskId: string, errors: TaskError[]];
};
export declare class DAGEngine extends EventEmitter<DAGEngineEvents> {
    private nodeHandlers;
    private options;
    private activeExecutions;
    constructor(options?: DAGExecutionOptions);
    registerNodeHandler(type: TaskNodeType, handler: DAGNodeHandler): void;
    createDAG(taskId: string): TaskDAGBuilder;
    execute(dag: TaskDAG, context: Omit<DAGExecutionContext, 'setNodeResult' | 'emitProgress' | 'log'> & {
        logger?: (level: 'info' | 'warn' | 'error', message: string, ...args: unknown[]) => void;
    }, checkpoint?: {
        completedNodeIds: string[];
        nodeResults: Record<string, Record<string, unknown>>;
    }): Promise<Map<string, Record<string, unknown>>>;
    cancel(taskId: string): void;
    pause(taskId: string): void;
    resume(taskId: string): void;
    getExecutionState(taskId: string): TaskDAG | undefined;
    private startNode;
    private failNode;
    private getReadyNodes;
    private getDependentNodes;
    private waitForNodeChange;
    private cloneDAG;
}
export declare class TaskDAGBuilder {
    private taskId;
    private nodes;
    private edges;
    private nodeIds;
    constructor(taskId: string);
    addNode(config: {
        type: TaskNodeType;
        name: string;
        dependencies?: string[];
        language?: string;
        segmentId?: string;
        payload?: Record<string, unknown>;
        maxRetries?: number;
        timeoutMs?: number;
    }): string;
    addEdge(from: string, to: string, condition?: DAGEdge['condition']): void;
    addFanOut(parentId: string, children: Array<{
        type: TaskNodeType;
        name: string;
        language?: string;
        segmentId?: string;
        payload?: Record<string, unknown>;
    }>): string[];
    addFanIn(childIds: string[], aggregator: {
        type: TaskNodeType;
        name: string;
        payload?: Record<string, unknown>;
    }): string;
    build(): TaskDAG;
    private hasCycle;
}
export declare class DAGExecutionError extends Error {
    taskId: string;
    errors: TaskError[];
    constructor(taskId: string, errors: TaskError[]);
}
export {};
