import type { LanguageCode } from './domain';
export type TaskStatus = 'created' | 'queued' | 'pending_resources' | 'running' | 'waiting_review' | 'reviewing' | 'paused' | 'completed' | 'failed' | 'cancelled' | 'retrying';
export type TaskNodeStatus = 'pending' | 'ready' | 'running' | 'completed' | 'failed' | 'skipped' | 'retry_waiting' | 'paused';
export type TaskNodeType = 'media_upload' | 'media_transcode' | 'audio_extract' | 'media_segment' | 'speaker_diarization' | 'asr_transcribe' | 'glossary_preprocess' | 'machine_translate' | 'human_review_translation' | 'tts_synthesize' | 'duration_align' | 'lip_sync' | 'lip_sync_quality_check' | 'subtitle_generate' | 'subtitle_burn' | 'final_composite' | 'timeline_review' | 'billing_calculate';
export interface TaskConfig {
    sourceLanguage: LanguageCode;
    targetLanguages: LanguageCode[];
    segmentStrategy: 'sentence' | 'scene' | 'auto';
    speakerSeparation: boolean;
    asrProvider?: string;
    translatorProvider?: string;
    ttsProvider?: string;
    lipSyncProvider?: string;
    mediaProcessor?: string;
    ttsVoiceMapping?: Partial<Record<string, Partial<Record<LanguageCode, string>>>>;
    ttsSpeed?: number;
    ttsEmotionMapping?: Record<string, string>;
    lipSyncQuality?: 'fast' | 'balanced' | 'high';
    generateSubtitles: boolean;
    subtitleFormats: Array<'srt' | 'vtt' | 'ass'>;
    burnSubtitles: boolean;
    glossaryIds?: string[];
    requireHumanReview: boolean;
    reviewStages: Array<'asr' | 'translation' | 'tts' | 'lip_sync' | 'final'>;
    maxRetries: number;
    priority?: number;
}
export interface TaskProgress {
    taskId: string;
    overallPercent: number;
    currentStage: string;
    stagePercent: number;
    etaSeconds?: number;
    startedAt?: Date;
    completedAt?: Date;
    nodeProgress: Record<string, TaskNodeProgress>;
    languageProgress?: Partial<Record<LanguageCode, {
        percent: number;
        stage: string;
    }>>;
}
export interface TaskNodeProgress {
    nodeId: string;
    nodeType: TaskNodeType;
    status: TaskNodeStatus;
    percent: number;
    message?: string;
    startedAt?: Date;
    completedAt?: Date;
    retryCount: number;
    error?: string;
}
export interface VideoTask {
    id: string;
    tenantId: string;
    userId: string;
    name: string;
    sourceVideoId: string;
    config: TaskConfig;
    status: TaskStatus;
    timelineId?: string;
    progress: TaskProgress;
    outputs: TaskOutput[];
    errors: TaskError[];
    createdAt: Date;
    updatedAt: Date;
    priority: number;
    dag?: TaskDAG;
    checkpoint?: TaskCheckpoint;
}
export interface TaskOutput {
    id: string;
    taskId: string;
    type: 'video' | 'audio' | 'subtitle' | 'timeline' | 'report';
    language?: LanguageCode;
    format?: string;
    url: string;
    sizeBytes: number;
    createdAt: Date;
    metadata?: Record<string, unknown>;
}
export interface TaskError {
    id: string;
    taskId: string;
    nodeId?: string;
    timestamp: Date;
    code: string;
    message: string;
    severity: 'warning' | 'error' | 'fatal';
    retryable: boolean;
    context?: Record<string, unknown>;
}
export interface DAGNode {
    id: string;
    type: TaskNodeType;
    name: string;
    dependencies: string[];
    status: TaskNodeStatus;
    retryCount: number;
    maxRetries: number;
    timeoutMs?: number;
    payload?: Record<string, unknown>;
    result?: Record<string, unknown>;
    error?: TaskError;
    language?: LanguageCode;
    segmentId?: string;
    estimatedDurationMs?: number;
    workerId?: string;
    startedAt?: Date;
    completedAt?: Date;
}
export interface DAGEdge {
    from: string;
    to: string;
    condition?: 'success' | 'failure' | 'always';
}
export interface TaskDAG {
    taskId: string;
    nodes: DAGNode[];
    edges: DAGEdge[];
    entryNodes: string[];
    exitNodes: string[];
}
export interface TaskCheckpoint {
    taskId: string;
    version: number;
    createdAt: Date;
    completedNodeIds: string[];
    timelineSnapshotId?: string;
    outputsSnapshot: TaskOutput[];
    nodeResults: Record<string, Record<string, unknown>>;
}
