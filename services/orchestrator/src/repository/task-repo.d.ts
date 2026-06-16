import type { VideoTask, TaskProgress, TaskCheckpoint, TaskOutput } from '@videoloc/common';
import type { FullTimeline, TaskStatus } from '@videoloc/common';
export declare class TaskRepository {
    tasks: Map<string, VideoTask>;
    timelines: Map<string, FullTimeline>;
    checkpoints: Map<string, TaskCheckpoint[]>;
    saveTask(task: VideoTask): VideoTask;
    getTask(id: string): VideoTask | undefined;
    listTasks(tenantId?: string): VideoTask[];
    updateStatus(id: string, status: TaskStatus): VideoTask | undefined;
    updateProgress(id: string, progress: Partial<TaskProgress>): VideoTask | undefined;
    saveTimeline(timeline: FullTimeline): FullTimeline;
    getTimeline(id: string): FullTimeline | undefined;
    getTimelineByTask(taskId: string): FullTimeline | undefined;
    addCheckpoint(taskId: string, cp: TaskCheckpoint): void;
    getLatestCheckpoint(taskId: string): TaskCheckpoint | undefined;
    getCheckpoints(taskId: string): TaskCheckpoint[];
    addOutput(taskId: string, output: TaskOutput): VideoTask | undefined;
}
