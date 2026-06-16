import type { LanguageCode, FullTimeline } from '@videoloc/common';
export type ReviewStage = 'asr' | 'translation' | 'tts' | 'lip_sync' | 'final';
export interface SegmentReview {
    id: string;
    taskId: string;
    segmentId: string;
    stage: ReviewStage;
    language?: LanguageCode;
    reviewedBy: string;
    reviewedAt: Date;
    status: 'approved' | 'rejected' | 'adjusted';
    comments?: string;
    asr?: {
        originalText: string;
        correctedText?: string;
        confidence: number;
        timingAdjustment?: {
            startTimeMs?: number;
            endTimeMs?: number;
        };
    };
    translation?: {
        originalText: string;
        sourceLang: LanguageCode;
        targetLang: LanguageCode;
        correctedText?: string;
        alternatives?: string[];
    };
    tts?: {
        voiceId?: string;
        originalSpeed: number;
        adjustedSpeed?: number;
        originalPitch: number;
        adjustedPitch?: number;
        emotion?: string;
        reSynthesizeRequired: boolean;
    };
    lipSync?: {
        originalQuality: number;
        requiresRedo: boolean;
    };
    flags?: {
        requiresReProcessing: boolean;
        reprocessStages: ReviewStage[];
    };
}
export interface ReviewSession {
    id: string;
    taskId: string;
    stage: ReviewStage;
    reviewerId: string;
    startedAt: Date;
    lastActivityAt: Date;
    completedAt?: Date;
    status: 'in_progress' | 'completed' | 'abandoned';
    reviewedSegmentIds: string[];
    totalSegments: number;
    progressPercent: number;
}
export interface ReworkRequest {
    id: string;
    taskId: string;
    requestedBy: string;
    createdAt: Date;
    stages: ReviewStage[];
    segmentIds: string[];
    language?: LanguageCode;
    reason: string;
    priority: 'low' | 'medium' | 'high' | 'critical';
    status: 'pending' | 'in_progress' | 'completed';
    assignedWorker?: string;
    completedAt?: Date;
}
export declare class ReviewRepository {
    reviews: Map<string, SegmentReview>;
    sessions: Map<string, ReviewSession[]>;
    reworks: Map<string, ReworkRequest[]>;
    timelines: Map<string, FullTimeline>;
    saveReview(review: SegmentReview): SegmentReview;
    getReview(id: string): SegmentReview | undefined;
    getReviewsByTask(taskId: string): SegmentReview[];
    getReviewsBySegment(taskId: string, segmentId: string): SegmentReview[];
    getReviewsByStage(taskId: string, stage: ReviewStage): SegmentReview[];
    saveSession(session: ReviewSession): ReviewSession;
    getSessions(taskId: string): ReviewSession[];
    getActiveSession(taskId: string): ReviewSession | undefined;
    saveRework(rework: ReworkRequest): ReworkRequest;
    getReworks(taskId: string): ReworkRequest[];
    updateRework(taskId: string, reworkId: string, updates: Partial<ReworkRequest>): ReworkRequest | undefined;
    saveTimeline(tl: FullTimeline): FullTimeline;
    getTimeline(id: string): FullTimeline | undefined;
}
