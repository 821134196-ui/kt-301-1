import type { VideoTask, TaskProgress, TaskCheckpoint, TaskOutput } from '@videoloc/common';
import type { FullTimeline, TaskDAG, TaskStatus } from '@videoloc/common';
import type { LanguageCode } from '@videoloc/common';

export class TaskRepository {
  tasks: Map<string, VideoTask> = new Map();
  timelines: Map<string, FullTimeline> = new Map();
  checkpoints: Map<string, TaskCheckpoint[]> = new Map();

  saveTask(task: VideoTask): VideoTask {
    task.updatedAt = new Date();
    this.tasks.set(task.id, task);
    return task;
  }
  getTask(id: string): VideoTask | undefined {
    return this.tasks.get(id);
  }
  listTasks(tenantId?: string): VideoTask[] {
    const all = Array.from(this.tasks.values());
    return tenantId ? all.filter(t => t.tenantId === tenantId) : all;
  }
  updateStatus(id: string, status: TaskStatus): VideoTask | undefined {
    const t = this.tasks.get(id);
    if (t) {
      t.status = status;
      t.updatedAt = new Date();
      return t;
    }
  }
  updateProgress(id: string, progress: Partial<TaskProgress>): VideoTask | undefined {
    const t = this.tasks.get(id);
    if (t) {
      t.progress = { ...t.progress, ...progress };
      t.updatedAt = new Date();
      return t;
    }
  }
  saveTimeline(timeline: FullTimeline): FullTimeline {
    this.timelines.set(timeline.id, timeline);
    return timeline;
  }
  getTimeline(id: string): FullTimeline | undefined {
    return this.timelines.get(id);
  }
  getTimelineByTask(taskId: string): FullTimeline | undefined {
    return Array.from(this.timelines.values()).find(t => t.taskId === taskId);
  }
  addCheckpoint(taskId: string, cp: TaskCheckpoint) {
    const arr = this.checkpoints.get(taskId) ?? [];
    arr.push(cp);
    this.checkpoints.set(taskId, arr);
  }
  getLatestCheckpoint(taskId: string): TaskCheckpoint | undefined {
    const arr = this.checkpoints.get(taskId);
    return arr && arr.length > 0 ? arr[arr.length - 1] : undefined;
  }
  getCheckpoints(taskId: string): TaskCheckpoint[] {
    return this.checkpoints.get(taskId) ?? [];
  }
  addOutput(taskId: string, output: TaskOutput): VideoTask | undefined {
    const t = this.tasks.get(taskId);
    if (t) {
      t.outputs.push(output);
      t.updatedAt = new Date();
      return t;
    }
  }
}
