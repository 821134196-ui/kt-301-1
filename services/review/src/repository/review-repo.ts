import type {
  ReviewAnnotation,
  TimelineSegment,
  LanguageCode,
  FullTimeline,
  TranslationResult,
  ASRResult,
  TTSAudioSegment,
} from '@videoloc/common';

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
    timingAdjustment?: { startTimeMs?: number; endTimeMs?: number };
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

export class ReviewRepository {
  reviews: Map<string, SegmentReview> = new Map();
  sessions: Map<string, ReviewSession[]> = new Map();
  reworks: Map<string, ReworkRequest[]> = new Map();
  timelines: Map<string, FullTimeline> = new Map();

  saveReview(review: SegmentReview): SegmentReview {
    this.reviews.set(review.id, review);
    return review;
  }
  getReview(id: string): SegmentReview | undefined {
    return this.reviews.get(id);
  }
  getReviewsByTask(taskId: string): SegmentReview[] {
    return Array.from(this.reviews.values()).filter(r => r.taskId === taskId);
  }
  getReviewsBySegment(taskId: string, segmentId: string): SegmentReview[] {
    return this.getReviewsByTask(taskId).filter(r => r.segmentId === segmentId);
  }
  getReviewsByStage(taskId: string, stage: ReviewStage): SegmentReview[] {
    return this.getReviewsByTask(taskId).filter(r => r.stage === stage);
  }

  saveSession(session: ReviewSession): ReviewSession {
    const arr = this.sessions.get(session.taskId) ?? [];
    const existingIdx = arr.findIndex(s => s.id === session.id);
    if (existingIdx >= 0) {
      arr[existingIdx] = session;
    } else {
      arr.push(session);
    }
    this.sessions.set(session.taskId, arr);
    return session;
  }
  getSessions(taskId: string): ReviewSession[] {
    return this.sessions.get(taskId) ?? [];
  }
  getActiveSession(taskId: string): ReviewSession | undefined {
    return this.getSessions(taskId).find(s => s.status === 'in_progress');
  }

  saveRework(rework: ReworkRequest): ReworkRequest {
    const arr = this.reworks.get(rework.taskId) ?? [];
    arr.push(rework);
    this.reworks.set(rework.taskId, arr);
    return rework;
  }
  getReworks(taskId: string): ReworkRequest[] {
    return this.reworks.get(taskId) ?? [];
  }
  updateRework(taskId: string, reworkId: string, updates: Partial<ReworkRequest>): ReworkRequest | undefined {
    const arr = this.reworks.get(taskId);
    if (!arr) return undefined;
    const idx = arr.findIndex(r => r.id === reworkId);
    if (idx < 0) return undefined;
    arr[idx] = { ...arr[idx], ...updates, lastActivityAt: new Date() } as ReworkRequest;
    return arr[idx];
  }

  saveTimeline(tl: FullTimeline): FullTimeline {
    this.timelines.set(tl.id, tl);
    return tl;
  }
  getTimeline(id: string): FullTimeline | undefined {
    return this.timelines.get(id);
  }
}
