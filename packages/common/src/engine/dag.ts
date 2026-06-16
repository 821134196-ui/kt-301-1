import { EventEmitter } from 'eventemitter3';
import { v4 as uuidv4 } from 'uuid';
import type {
  TaskDAG,
  DAGNode,
  DAGEdge,
  TaskNodeStatus,
  TaskNodeType,
  TaskError,
} from '../types/task';

export interface DAGExecutionOptions {
  maxParallelism?: number;
  nodeTimeoutMs?: number;
  defaultMaxRetries?: number;
}

export type DAGNodeHandler = (
  node: DAGNode,
  context: DAGExecutionContext
) => Promise<Record<string, unknown>>;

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

export class DAGEngine extends EventEmitter<DAGEngineEvents> {
  private nodeHandlers: Map<TaskNodeType, DAGNodeHandler> = new Map();
  private options: Required<DAGExecutionOptions>;
  private activeExecutions: Map<string, DAGExecutionState> = new Map();

  constructor(options: DAGExecutionOptions = {}) {
    super();
    this.options = {
      maxParallelism: options.maxParallelism ?? 4,
      nodeTimeoutMs: options.nodeTimeoutMs ?? 30 * 60 * 1000,
      defaultMaxRetries: options.defaultMaxRetries ?? 3,
    };
  }

  registerNodeHandler(type: TaskNodeType, handler: DAGNodeHandler): void {
    this.nodeHandlers.set(type, handler);
  }

  createDAG(taskId: string): TaskDAGBuilder {
    return new TaskDAGBuilder(taskId);
  }

  async execute(
    dag: TaskDAG,
    context: Omit<DAGExecutionContext, 'setNodeResult' | 'emitProgress' | 'log'> & {
      logger?: (level: 'info' | 'warn' | 'error', message: string, ...args: unknown[]) => void;
    },
    checkpoint?: { completedNodeIds: string[]; nodeResults: Record<string, Record<string, unknown>> }
  ): Promise<Map<string, Record<string, unknown>>> {
    const state: DAGExecutionState = {
      dag: this.cloneDAG(dag),
      nodeResults: new Map(),
      running: new Set(),
      errors: [],
    };

    if (checkpoint) {
      for (const nodeId of checkpoint.completedNodeIds) {
        const node = state.dag.nodes.find(n => n.id === nodeId);
        if (node) {
          node.status = 'completed';
        }
      }
      for (const [nodeId, result] of Object.entries(checkpoint.nodeResults)) {
        state.nodeResults.set(nodeId, result);
      }
    }

    this.activeExecutions.set(context.taskId, state);

    const logger = context.logger ?? ((level, message, ...args) => {
      console[level](`[DAG][${context.taskId}] ${message}`, ...args);
    });

    const execContext: DAGExecutionContext = {
      ...context,
      nodeResults: state.nodeResults,
      setNodeResult: (nodeId: string, result: Record<string, unknown>) => {
        state.nodeResults.set(nodeId, result);
      },
      emitProgress: (nodeId: string, percent: number, message?: string) => {
        this.emit('progress', nodeId, percent, message);
      },
      log: logger,
    };

    try {
      while (true) {
        const readyNodes = this.getReadyNodes(state);
        const pendingNodes = state.dag.nodes.filter(n => n.status === 'pending');
        const runningCount = state.running.size;

        if (readyNodes.length === 0 && runningCount === 0) {
          const failedNodes = state.dag.nodes.filter(n => n.status === 'failed');
          if (failedNodes.length > 0) {
            this.emit('dag:fail', context.taskId, state.errors);
            throw new DAGExecutionError(context.taskId, state.errors);
          }
          this.emit('dag:complete', context.taskId, state.nodeResults);
          return state.nodeResults;
        }

        const availableSlots = this.options.maxParallelism - runningCount;
        const nodesToStart = readyNodes.slice(0, Math.max(0, availableSlots));

        if (nodesToStart.length > 0) {
          for (const node of nodesToStart) {
            this.startNode(node, state, execContext).catch(err => {
              logger('error', `Unhandled error in node ${node.id}:`, err);
            });
          }
        }

        if (pendingNodes.length === 0 && runningCount === 0 && readyNodes.length === 0) {
          break;
        }

        await this.waitForNodeChange(state);
      }

      const failedNodes = state.dag.nodes.filter(n => n.status === 'failed');
      if (failedNodes.length > 0) {
        this.emit('dag:fail', context.taskId, state.errors);
        throw new DAGExecutionError(context.taskId, state.errors);
      }

      this.emit('dag:complete', context.taskId, state.nodeResults);
      return state.nodeResults;
    } finally {
      this.activeExecutions.delete(context.taskId);
    }
  }

  cancel(taskId: string): void {
    const state = this.activeExecutions.get(taskId);
    if (state) {
      state.cancelled = true;
      for (const nodeId of state.running) {
        const node = state.dag.nodes.find(n => n.id === nodeId);
        if (node) {
          node.status = 'skipped';
          this.emit('node:status-change', nodeId, 'running', 'skipped');
        }
      }
    }
  }

  pause(taskId: string): void {
    const state = this.activeExecutions.get(taskId);
    if (state) {
      state.paused = true;
    }
  }

  resume(taskId: string): void {
    const state = this.activeExecutions.get(taskId);
    if (state) {
      state.paused = false;
      state.resolver?.();
    }
  }

  getExecutionState(taskId: string): TaskDAG | undefined {
    return this.activeExecutions.get(taskId)?.dag;
  }

  private async startNode(
    node: DAGNode,
    state: DAGExecutionState,
    context: DAGExecutionContext
  ): Promise<void> {
    state.running.add(node.id);
    const oldStatus = node.status;
    node.status = 'running';
    node.startedAt = new Date();
    this.emit('node:status-change', node.id, oldStatus, 'running');
    this.emit('node:start', node);
    context.log('info', `Starting node ${node.id} (${node.type})`);

    const handler = this.nodeHandlers.get(node.type);
    if (!handler) {
      await this.failNode(node, state, context, {
        id: uuidv4(),
        taskId: context.taskId,
        nodeId: node.id,
        timestamp: new Date(),
        code: 'NO_HANDLER',
        message: `No handler registered for node type: ${node.type}`,
        severity: 'fatal',
        retryable: false,
      });
      return;
    }

    const timeoutMs = node.timeoutMs ?? this.options.nodeTimeoutMs;
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Node ${node.id} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    try {
      const result = await Promise.race([
        handler(node, context),
        timeoutPromise,
      ]);

      node.result = result;
      state.nodeResults.set(node.id, result);
      node.status = 'completed';
      node.completedAt = new Date();
      state.running.delete(node.id);
      this.emit('node:status-change', node.id, 'running', 'completed');
      this.emit('node:complete', node, result);
      context.log('info', `Node ${node.id} completed successfully`);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const taskError: TaskError = {
        id: uuidv4(),
        taskId: context.taskId,
        nodeId: node.id,
        timestamp: new Date(),
        code: 'NODE_EXECUTION_FAILED',
        message: errorMessage,
        severity: 'error',
        retryable: true,
        context: { error: String(err) },
      };

      const maxRetries = node.maxRetries ?? this.options.defaultMaxRetries;
      if (node.retryCount < maxRetries) {
        node.retryCount++;
        this.emit('node:retry', node, node.retryCount);
        context.log('warn', `Node ${node.id} failed, retry ${node.retryCount}/${maxRetries}: ${errorMessage}`);

        const backoffMs = 1000 * Math.pow(2, node.retryCount - 1);
        await new Promise(resolve => setTimeout(resolve, backoffMs));

        node.status = 'pending';
        state.running.delete(node.id);
        this.emit('node:status-change', node.id, 'running', 'pending');
        return;
      }

      await this.failNode(node, state, context, taskError);
    } finally {
      state.resolver?.();
    }
  }

  private async failNode(
    node: DAGNode,
    state: DAGExecutionState,
    context: DAGExecutionContext,
    error: TaskError
  ): Promise<void> {
    node.status = 'failed';
    node.error = error;
    node.completedAt = new Date();
    state.running.delete(node.id);
    state.errors.push(error);
    this.emit('node:status-change', node.id, 'running', 'failed');
    this.emit('node:fail', node, error);
    context.log('error', `Node ${node.id} failed permanently: ${error.message}`);

    const affectedNodes = this.getDependentNodes(node.id, state.dag);
    for (const depNode of affectedNodes) {
      if (depNode.status === 'pending') {
        depNode.status = 'skipped';
        this.emit('node:status-change', depNode.id, 'pending', 'skipped');
      }
    }
  }

  private getReadyNodes(state: DAGExecutionState): DAGNode[] {
    if (state.paused || state.cancelled) return [];

    return state.dag.nodes.filter(node => {
      if (node.status !== 'pending') return false;

      const dependencies = state.dag.edges
        .filter(e => e.to === node.id)
        .map(e => e.from);

      if (dependencies.length === 0) return true;

      return dependencies.every(depId => {
        const depNode = state.dag.nodes.find(n => n.id === depId);
        if (!depNode) return false;

        const edge = state.dag.edges.find(e => e.from === depId && e.to === node.id);
        const condition = edge?.condition ?? 'success';

        switch (condition) {
          case 'success':
            return depNode.status === 'completed';
          case 'failure':
            return depNode.status === 'failed';
          case 'always':
            return depNode.status === 'completed' || depNode.status === 'failed' || depNode.status === 'skipped';
          default:
            return depNode.status === 'completed';
        }
      });
    });
  }

  private getDependentNodes(nodeId: string, dag: TaskDAG): DAGNode[] {
    const result: DAGNode[] = [];
    const visited = new Set<string>();

    const traverse = (id: string) => {
      if (visited.has(id)) return;
      visited.add(id);

      const dependents = dag.edges
        .filter(e => e.from === id)
        .map(e => dag.nodes.find(n => n.id === e.to))
        .filter((n): n is DAGNode => n !== undefined);

      for (const dep of dependents) {
        result.push(dep);
        traverse(dep.id);
      }
    };

    traverse(nodeId);
    return result;
  }

  private waitForNodeChange(state: DAGExecutionState): Promise<void> {
    return new Promise<void>(resolve => {
      state.resolver = resolve;
    });
  }

  private cloneDAG(dag: TaskDAG): TaskDAG {
    return {
      taskId: dag.taskId,
      nodes: dag.nodes.map(n => ({ ...n, dependencies: [...n.dependencies] })),
      edges: dag.edges.map(e => ({ ...e })),
      entryNodes: [...dag.entryNodes],
      exitNodes: [...dag.exitNodes],
    };
  }
}

export class TaskDAGBuilder {
  private taskId: string;
  private nodes: DAGNode[] = [];
  private edges: DAGEdge[] = [];
  private nodeIds: Set<string> = new Set();

  constructor(taskId: string) {
    this.taskId = taskId;
  }

  addNode(config: {
    type: TaskNodeType;
    name: string;
    dependencies?: string[];
    language?: string;
    segmentId?: string;
    payload?: Record<string, unknown>;
    maxRetries?: number;
    timeoutMs?: number;
  }): string {
    const nodeId = `${config.type}_${uuidv4().slice(0, 8)}`;
    if (this.nodeIds.has(nodeId)) {
      return this.addNode(config);
    }
    this.nodeIds.add(nodeId);

    const node: DAGNode = {
      id: nodeId,
      type: config.type,
      name: config.name,
      dependencies: config.dependencies ?? [],
      status: 'pending',
      retryCount: 0,
      maxRetries: config.maxRetries ?? 3,
      timeoutMs: config.timeoutMs,
      payload: config.payload,
      language: config.language as any,
      segmentId: config.segmentId,
    };
    this.nodes.push(node);

    for (const depId of config.dependencies ?? []) {
      this.edges.push({ from: depId, to: nodeId, condition: 'success' });
    }

    return nodeId;
  }

  addEdge(from: string, to: string, condition: DAGEdge['condition'] = 'success'): void {
    if (!this.nodeIds.has(from) || !this.nodeIds.has(to)) {
      throw new Error(`Edge references unknown node: from=${from} to=${to}`);
    }
    this.edges.push({ from, to, condition });
  }

  addFanOut(
    parentId: string,
    children: Array<{
      type: TaskNodeType;
      name: string;
      language?: string;
      segmentId?: string;
      payload?: Record<string, unknown>;
    }>
  ): string[] {
    return children.map(child =>
      this.addNode({
        ...child,
        dependencies: [parentId],
      })
    );
  }

  addFanIn(
    childIds: string[],
    aggregator: {
      type: TaskNodeType;
      name: string;
      payload?: Record<string, unknown>;
    }
  ): string {
    return this.addNode({
      ...aggregator,
      dependencies: childIds,
    });
  }

  build(): TaskDAG {
    const entryNodes = this.nodes
      .filter(n => n.dependencies.length === 0)
      .map(n => n.id);

    const hasDependents = new Set(this.edges.map(e => e.from));
    const exitNodes = this.nodes
      .filter(n => !hasDependents.has(n.id))
      .map(n => n.id);

    if (this.hasCycle()) {
      throw new Error('DAG contains a cycle');
    }

    return {
      taskId: this.taskId,
      nodes: this.nodes,
      edges: this.edges,
      entryNodes,
      exitNodes,
    };
  }

  private hasCycle(): boolean {
    const visited = new Set<string>();
    const recStack = new Set<string>();

    const dfs = (nodeId: string): boolean => {
      if (recStack.has(nodeId)) return true;
      if (visited.has(nodeId)) return false;

      visited.add(nodeId);
      recStack.add(nodeId);

      const dependents = this.edges
        .filter(e => e.from === nodeId)
        .map(e => e.to);

      for (const dep of dependents) {
        if (dfs(dep)) return true;
      }

      recStack.delete(nodeId);
      return false;
    };

    for (const node of this.nodes) {
      if (dfs(node.id)) return true;
    }
    return false;
  }
}

interface DAGExecutionState {
  dag: TaskDAG;
  nodeResults: Map<string, Record<string, unknown>>;
  running: Set<string>;
  errors: TaskError[];
  cancelled?: boolean;
  paused?: boolean;
  resolver?: () => void;
}

export class DAGExecutionError extends Error {
  constructor(
    public taskId: string,
    public errors: TaskError[]
  ) {
    super(`DAG execution failed for task ${taskId} with ${errors.length} errors`);
    this.name = 'DAGExecutionError';
  }
}
