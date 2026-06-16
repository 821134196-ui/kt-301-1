"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DAGExecutionError = exports.TaskDAGBuilder = exports.DAGEngine = void 0;
const eventemitter3_1 = require("eventemitter3");
const uuid_1 = require("uuid");
class DAGEngine extends eventemitter3_1.EventEmitter {
    nodeHandlers = new Map();
    options;
    activeExecutions = new Map();
    constructor(options = {}) {
        super();
        this.options = {
            maxParallelism: options.maxParallelism ?? 4,
            nodeTimeoutMs: options.nodeTimeoutMs ?? 30 * 60 * 1000,
            defaultMaxRetries: options.defaultMaxRetries ?? 3,
        };
    }
    registerNodeHandler(type, handler) {
        this.nodeHandlers.set(type, handler);
    }
    createDAG(taskId) {
        return new TaskDAGBuilder(taskId);
    }
    async execute(dag, context, checkpoint) {
        const state = {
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
        const execContext = {
            ...context,
            nodeResults: state.nodeResults,
            setNodeResult: (nodeId, result) => {
                state.nodeResults.set(nodeId, result);
            },
            emitProgress: (nodeId, percent, message) => {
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
        }
        finally {
            this.activeExecutions.delete(context.taskId);
        }
    }
    cancel(taskId) {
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
    pause(taskId) {
        const state = this.activeExecutions.get(taskId);
        if (state) {
            state.paused = true;
        }
    }
    resume(taskId) {
        const state = this.activeExecutions.get(taskId);
        if (state) {
            state.paused = false;
            state.resolver?.();
        }
    }
    getExecutionState(taskId) {
        return this.activeExecutions.get(taskId)?.dag;
    }
    async startNode(node, state, context) {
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
                id: (0, uuid_1.v4)(),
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
        const timeoutPromise = new Promise((_, reject) => {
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
        }
        catch (err) {
            const errorMessage = err instanceof Error ? err.message : String(err);
            const taskError = {
                id: (0, uuid_1.v4)(),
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
        }
        finally {
            state.resolver?.();
        }
    }
    async failNode(node, state, context, error) {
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
    getReadyNodes(state) {
        if (state.paused || state.cancelled)
            return [];
        return state.dag.nodes.filter(node => {
            if (node.status !== 'pending')
                return false;
            const dependencies = state.dag.edges
                .filter(e => e.to === node.id)
                .map(e => e.from);
            if (dependencies.length === 0)
                return true;
            return dependencies.every(depId => {
                const depNode = state.dag.nodes.find(n => n.id === depId);
                if (!depNode)
                    return false;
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
    getDependentNodes(nodeId, dag) {
        const result = [];
        const visited = new Set();
        const traverse = (id) => {
            if (visited.has(id))
                return;
            visited.add(id);
            const dependents = dag.edges
                .filter(e => e.from === id)
                .map(e => dag.nodes.find(n => n.id === e.to))
                .filter((n) => n !== undefined);
            for (const dep of dependents) {
                result.push(dep);
                traverse(dep.id);
            }
        };
        traverse(nodeId);
        return result;
    }
    waitForNodeChange(state) {
        return new Promise(resolve => {
            state.resolver = resolve;
        });
    }
    cloneDAG(dag) {
        return {
            taskId: dag.taskId,
            nodes: dag.nodes.map(n => ({ ...n, dependencies: [...n.dependencies] })),
            edges: dag.edges.map(e => ({ ...e })),
            entryNodes: [...dag.entryNodes],
            exitNodes: [...dag.exitNodes],
        };
    }
}
exports.DAGEngine = DAGEngine;
class TaskDAGBuilder {
    taskId;
    nodes = [];
    edges = [];
    nodeIds = new Set();
    constructor(taskId) {
        this.taskId = taskId;
    }
    addNode(config) {
        const nodeId = `${config.type}_${(0, uuid_1.v4)().slice(0, 8)}`;
        if (this.nodeIds.has(nodeId)) {
            return this.addNode(config);
        }
        this.nodeIds.add(nodeId);
        const node = {
            id: nodeId,
            type: config.type,
            name: config.name,
            dependencies: config.dependencies ?? [],
            status: 'pending',
            retryCount: 0,
            maxRetries: config.maxRetries ?? 3,
            timeoutMs: config.timeoutMs,
            payload: config.payload,
            language: config.language,
            segmentId: config.segmentId,
        };
        this.nodes.push(node);
        for (const depId of config.dependencies ?? []) {
            this.edges.push({ from: depId, to: nodeId, condition: 'success' });
        }
        return nodeId;
    }
    addEdge(from, to, condition = 'success') {
        if (!this.nodeIds.has(from) || !this.nodeIds.has(to)) {
            throw new Error(`Edge references unknown node: from=${from} to=${to}`);
        }
        this.edges.push({ from, to, condition });
    }
    addFanOut(parentId, children) {
        return children.map(child => this.addNode({
            ...child,
            dependencies: [parentId],
        }));
    }
    addFanIn(childIds, aggregator) {
        return this.addNode({
            ...aggregator,
            dependencies: childIds,
        });
    }
    build() {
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
    hasCycle() {
        const visited = new Set();
        const recStack = new Set();
        const dfs = (nodeId) => {
            if (recStack.has(nodeId))
                return true;
            if (visited.has(nodeId))
                return false;
            visited.add(nodeId);
            recStack.add(nodeId);
            const dependents = this.edges
                .filter(e => e.from === nodeId)
                .map(e => e.to);
            for (const dep of dependents) {
                if (dfs(dep))
                    return true;
            }
            recStack.delete(nodeId);
            return false;
        };
        for (const node of this.nodes) {
            if (dfs(node.id))
                return true;
        }
        return false;
    }
}
exports.TaskDAGBuilder = TaskDAGBuilder;
class DAGExecutionError extends Error {
    taskId;
    errors;
    constructor(taskId, errors) {
        super(`DAG execution failed for task ${taskId} with ${errors.length} errors`);
        this.taskId = taskId;
        this.errors = errors;
        this.name = 'DAGExecutionError';
    }
}
exports.DAGExecutionError = DAGExecutionError;
//# sourceMappingURL=dag.js.map