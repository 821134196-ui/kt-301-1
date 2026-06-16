"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TaskRepository = void 0;
class TaskRepository {
    tasks = new Map();
    timelines = new Map();
    checkpoints = new Map();
    saveTask(task) {
        task.updatedAt = new Date();
        this.tasks.set(task.id, task);
        return task;
    }
    getTask(id) {
        return this.tasks.get(id);
    }
    listTasks(tenantId) {
        const all = Array.from(this.tasks.values());
        return tenantId ? all.filter(t => t.tenantId === tenantId) : all;
    }
    updateStatus(id, status) {
        const t = this.tasks.get(id);
        if (t) {
            t.status = status;
            t.updatedAt = new Date();
            return t;
        }
    }
    updateProgress(id, progress) {
        const t = this.tasks.get(id);
        if (t) {
            t.progress = { ...t.progress, ...progress };
            t.updatedAt = new Date();
            return t;
        }
    }
    saveTimeline(timeline) {
        this.timelines.set(timeline.id, timeline);
        return timeline;
    }
    getTimeline(id) {
        return this.timelines.get(id);
    }
    getTimelineByTask(taskId) {
        return Array.from(this.timelines.values()).find(t => t.taskId === taskId);
    }
    addCheckpoint(taskId, cp) {
        const arr = this.checkpoints.get(taskId) ?? [];
        arr.push(cp);
        this.checkpoints.set(taskId, arr);
    }
    getLatestCheckpoint(taskId) {
        const arr = this.checkpoints.get(taskId);
        return arr && arr.length > 0 ? arr[arr.length - 1] : undefined;
    }
    getCheckpoints(taskId) {
        return this.checkpoints.get(taskId) ?? [];
    }
    addOutput(taskId, output) {
        const t = this.tasks.get(taskId);
        if (t) {
            t.outputs.push(output);
            t.updatedAt = new Date();
            return t;
        }
    }
}
exports.TaskRepository = TaskRepository;
//# sourceMappingURL=task-repo.js.map