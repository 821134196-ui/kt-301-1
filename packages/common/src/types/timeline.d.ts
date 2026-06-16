import type { LanguageCode, SegmentType, SubtitleEntry } from './domain';
export interface Timestamp {
    startTimeMs: number;
    endTimeMs: number;
}
export interface WordTimestamp extends Timestamp {
    word: string;
    confidence: number;
}
export interface ASRResult {
    id: string;
    segmentId: string;
    text: string;
    language: LanguageCode;
    confidence: number;
    words: WordTimestamp[];
    startTimeMs: number;
    endTimeMs: number;
    durationMs: number;
    provider: string;
    rawResponse?: Record<string, unknown>;
}
export interface TranslationAlternative {
    text: string;
    score?: number;
    provenance: 'mt' | 'glossary' | 'human' | 'review';
}
export interface TranslationResult {
    id: string;
    asrResultId: string;
    segmentId: string;
    sourceText: string;
    sourceLang: LanguageCode;
    targetLang: LanguageCode;
    translations: TranslationAlternative[];
    selectedTranslation: string;
    reviewed: boolean;
    reviewedBy?: string;
    reviewedAt?: Date;
    startTimeMs: number;
    endTimeMs: number;
    provider: string;
}
export interface TTSAudioSegment {
    id: string;
    translationResultId: string;
    segmentId: string;
    text: string;
    language: LanguageCode;
    speakerId?: string;
    voiceId: string;
    audioUrl: string;
    format: string;
    sampleRate: number;
    channels: number;
    originalDurationMs: number;
    targetDurationMs: number;
    stretchRatio: number;
    emotion?: string;
    speed: number;
    pitch: number;
    startTimeMs: number;
    endTimeMs: number;
    provider: string;
}
export interface LipSyncSegmentResult {
    id: string;
    ttsSegmentId: string;
    segmentId: string;
    lipSyncedClipUrl: string;
    qualityScore: number;
    confidence: number;
    startTimeMs: number;
    endTimeMs: number;
    provider: string;
    warnings?: string[];
}
export interface TimelineSegment {
    id: string;
    index: number;
    sourceVideoId: string;
    type: SegmentType;
    speakerId?: string;
    source: {
        startTimeMs: number;
        endTimeMs: number;
        durationMs: number;
    };
    asr?: ASRResult;
    translations: Partial<Record<LanguageCode, TranslationResult>>;
    tts: Partial<Record<LanguageCode, TTSAudioSegment>>;
    lipSync: Partial<Record<LanguageCode, LipSyncSegmentResult>>;
    subtitles: Partial<Record<LanguageCode, SubtitleEntry>>;
    review?: ReviewAnnotation;
    flags: {
        asrNeedsReview: boolean;
        translationNeedsReview: boolean;
        ttsNeedsAdjustment: boolean;
        lipSyncNeedsRedo: boolean;
    };
}
export interface ReviewAnnotation {
    reviewedBy: string;
    reviewedAt: Date;
    comments?: string;
    adjustedTiming?: {
        startTimeMs?: number;
        endTimeMs?: number;
    };
    adjustedText?: string;
    status: 'approved' | 'rejected' | 'adjusted';
}
export interface FullTimeline {
    id: string;
    taskId: string;
    sourceVideoId: string;
    durationMs: number;
    sourceLang: LanguageCode;
    targetLangs: LanguageCode[];
    segments: TimelineSegment[];
    createdAt: Date;
    updatedAt: Date;
    version: number;
}
export interface TimelineAlignmentResult {
    segmentId: string;
    language: LanguageCode;
    originalDuration: number;
    adjustedDuration: number;
    stretchRatio: number;
    overflowRisk: boolean;
    gapFilled: boolean;
    strategy: 'stretch' | 'trim' | 'split' | 'pad';
}
