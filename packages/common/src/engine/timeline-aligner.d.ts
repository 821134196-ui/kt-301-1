import type { TimelineSegment, FullTimeline, TimelineAlignmentResult } from '../types/timeline';
import type { LanguageCode } from '../types/domain';
export interface AlignmentOptions {
    maxStretchRatio: number;
    maxShrinkRatio: number;
    splitThresholdMs: number;
    gapToleranceMs: number;
    overlapToleranceMs: number;
    defaultPaddingMs: number;
    minimumSegmentDurationMs: number;
}
export interface TimelineAlignerStats {
    segmentsProcessed: number;
    stretchesApplied: number;
    shrinksApplied: number;
    splitsPerformed: number;
    gapsFilled: number;
    overflowRisks: number;
    totalSourceDuration: number;
    totalTargetDuration: number;
    languageBreakdown: Partial<Record<LanguageCode, {
        segments: number;
        avgStretchRatio: number;
        overflowCount: number;
    }>>;
}
export declare class TimelineAligner {
    private options;
    constructor(options?: Partial<AlignmentOptions>);
    alignTimeline(timeline: FullTimeline, language: LanguageCode): {
        alignedSegments: TimelineSegment[];
        alignmentResults: TimelineAlignmentResult[];
        stats: TimelineAlignerStats;
    };
    private alignSegmentDuration;
    private updateSegmentTiming;
    private resolveSegmentGapsAndOverlaps;
    validateAlignment(timeline: FullTimeline, language: LanguageCode): {
        valid: boolean;
        issues: Array<{
            type: 'gap' | 'overlap' | 'overflow' | 'short_segment' | 'timing_mismatch';
            segmentId: string;
            index: number;
            severity: 'warning' | 'error';
            message: string;
            detail?: Record<string, number>;
        }>;
    };
}
export declare function propagateTimestamps<T extends {
    startTimeMs: number;
    endTimeMs: number;
}>(source: {
    startTimeMs: number;
    endTimeMs: number;
}, target: T): T;
export declare function mergeWordTimestamps(words: Array<{
    startTimeMs: number;
    endTimeMs: number;
    word: string;
}>, maxGapMs?: number): Array<{
    startTimeMs: number;
    endTimeMs: number;
    words: string[];
}>;
