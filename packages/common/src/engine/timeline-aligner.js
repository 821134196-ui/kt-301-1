"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TimelineAligner = void 0;
exports.propagateTimestamps = propagateTimestamps;
exports.mergeWordTimestamps = mergeWordTimestamps;
const DEFAULT_OPTIONS = {
    maxStretchRatio: 1.4,
    maxShrinkRatio: 0.7,
    splitThresholdMs: 5000,
    gapToleranceMs: 200,
    overlapToleranceMs: 100,
    defaultPaddingMs: 150,
    minimumSegmentDurationMs: 300,
};
class TimelineAligner {
    options;
    constructor(options = {}) {
        this.options = { ...DEFAULT_OPTIONS, ...options };
    }
    alignTimeline(timeline, language) {
        const alignmentResults = [];
        const stats = {
            segmentsProcessed: 0,
            stretchesApplied: 0,
            shrinksApplied: 0,
            splitsPerformed: 0,
            gapsFilled: 0,
            overflowRisks: 0,
            totalSourceDuration: 0,
            totalTargetDuration: 0,
            languageBreakdown: {},
        };
        const langStats = stats.languageBreakdown[language] = {
            segments: 0,
            avgStretchRatio: 0,
            overflowCount: 0,
        };
        let totalStretchRatio = 0;
        const alignedSegments = [];
        for (let i = 0; i < timeline.segments.length; i++) {
            const segment = timeline.segments[i];
            const sourceDuration = segment.source.durationMs;
            stats.totalSourceDuration += sourceDuration;
            const tts = segment.tts[language];
            if (!tts) {
                alignedSegments.push(segment);
                continue;
            }
            stats.segmentsProcessed++;
            langStats.segments++;
            const originalDuration = tts.originalDurationMs;
            const targetDuration = sourceDuration;
            const rawRatio = originalDuration / targetDuration;
            const result = this.alignSegmentDuration(segment, language, originalDuration, targetDuration, rawRatio);
            alignmentResults.push(result);
            totalStretchRatio += result.stretchRatio;
            if (result.strategy === 'stretch') {
                stats.stretchesApplied++;
            }
            else if (result.strategy === 'trim') {
                stats.shrinksApplied++;
            }
            else if (result.strategy === 'split') {
                stats.splitsPerformed++;
            }
            if (result.overflowRisk) {
                stats.overflowRisks++;
                langStats.overflowCount++;
            }
            if (result.gapFilled) {
                stats.gapsFilled++;
            }
            stats.totalTargetDuration += result.adjustedDuration;
            const updatedSegment = this.updateSegmentTiming(segment, language, result);
            alignedSegments.push(updatedSegment);
        }
        this.resolveSegmentGapsAndOverlaps(alignedSegments, language, alignmentResults, stats);
        langStats.avgStretchRatio = langStats.segments > 0
            ? totalStretchRatio / langStats.segments
            : 0;
        return {
            alignedSegments,
            alignmentResults,
            stats,
        };
    }
    alignSegmentDuration(segment, language, originalDuration, targetDuration, rawRatio) {
        const opts = this.options;
        let adjustedDuration = originalDuration;
        let stretchRatio = 1;
        let overflowRisk = false;
        let gapFilled = false;
        let strategy = 'pad';
        if (originalDuration > targetDuration) {
            const requiredShrink = targetDuration / originalDuration;
            if (requiredShrink >= opts.maxShrinkRatio) {
                adjustedDuration = targetDuration;
                stretchRatio = requiredShrink;
                strategy = 'trim';
            }
            else if (originalDuration > opts.splitThresholdMs) {
                adjustedDuration = targetDuration;
                stretchRatio = requiredShrink;
                strategy = 'split';
                overflowRisk = true;
            }
            else {
                adjustedDuration = targetDuration;
                stretchRatio = requiredShrink;
                overflowRisk = true;
                strategy = 'trim';
            }
        }
        else if (originalDuration < targetDuration) {
            const requiredStretch = originalDuration / targetDuration;
            if (targetDuration - originalDuration <= opts.gapToleranceMs) {
                gapFilled = true;
                adjustedDuration = targetDuration;
                stretchRatio = requiredStretch;
                strategy = 'pad';
            }
            else {
                const possibleStretch = targetDuration * opts.maxStretchRatio;
                if (originalDuration <= possibleStretch) {
                    adjustedDuration = Math.min(targetDuration, originalDuration * opts.maxStretchRatio);
                    stretchRatio = originalDuration / adjustedDuration;
                    strategy = 'stretch';
                }
                else {
                    adjustedDuration = originalDuration * opts.maxStretchRatio;
                    stretchRatio = 1 / opts.maxStretchRatio;
                    overflowRisk = true;
                    strategy = 'stretch';
                }
            }
        }
        else {
            adjustedDuration = originalDuration;
            stretchRatio = 1;
            strategy = 'pad';
        }
        if (adjustedDuration < opts.minimumSegmentDurationMs) {
            adjustedDuration = opts.minimumSegmentDurationMs;
            overflowRisk = true;
        }
        return {
            segmentId: segment.id,
            language,
            originalDuration,
            adjustedDuration,
            stretchRatio,
            overflowRisk,
            gapFilled,
            strategy,
        };
    }
    updateSegmentTiming(segment, language, alignment) {
        const updated = { ...segment };
        if (updated.tts[language]) {
            updated.tts = {
                ...updated.tts,
                [language]: {
                    ...updated.tts[language],
                    targetDurationMs: alignment.adjustedDuration,
                    stretchRatio: alignment.stretchRatio,
                },
            };
        }
        if (updated.subtitles[language]) {
            const subtitle = updated.subtitles[language];
            const newDuration = alignment.adjustedDuration;
            updated.subtitles = {
                ...updated.subtitles,
                [language]: {
                    ...subtitle,
                    startTimeMs: segment.source.startTimeMs,
                    endTimeMs: segment.source.startTimeMs + newDuration,
                },
            };
        }
        return updated;
    }
    resolveSegmentGapsAndOverlaps(segments, language, alignmentResults, stats) {
        const opts = this.options;
        for (let i = 1; i < segments.length; i++) {
            const prev = segments[i - 1];
            const curr = segments[i];
            const prevEnd = prev.source.startTimeMs + (prev.tts[language]?.targetDurationMs ?? prev.source.durationMs);
            const currStart = curr.source.startTimeMs;
            const gap = currStart - prevEnd;
            if (gap > opts.gapToleranceMs) {
                stats.gapsFilled++;
                const result = alignmentResults.find(r => r.segmentId === prev.id);
                if (result) {
                    result.gapFilled = true;
                }
            }
            else if (gap < -opts.overlapToleranceMs) {
                const overlap = Math.abs(gap);
                const prevResult = alignmentResults.find(r => r.segmentId === prev.id);
                if (prevResult) {
                    prevResult.adjustedDuration = Math.max(opts.minimumSegmentDurationMs, prevResult.adjustedDuration - overlap / 2);
                    prevResult.overflowRisk = true;
                }
                stats.overflowRisks++;
            }
        }
    }
    validateAlignment(timeline, language) {
        const issues = [];
        const opts = this.options;
        let cumulativeEnd = 0;
        for (let i = 0; i < timeline.segments.length; i++) {
            const segment = timeline.segments[i];
            const tts = segment.tts[language];
            const sub = segment.subtitles[language];
            if (!tts)
                continue;
            if (tts.targetDurationMs < opts.minimumSegmentDurationMs) {
                issues.push({
                    type: 'short_segment',
                    segmentId: segment.id,
                    index: i,
                    severity: 'warning',
                    message: `Segment duration ${tts.targetDurationMs}ms below minimum ${opts.minimumSegmentDurationMs}ms`,
                    detail: { duration: tts.targetDurationMs, minimum: opts.minimumSegmentDurationMs },
                });
            }
            if (Math.abs(tts.targetDurationMs - segment.source.durationMs) > opts.gapToleranceMs) {
                issues.push({
                    type: 'timing_mismatch',
                    segmentId: segment.id,
                    index: i,
                    severity: tts.stretchRatio > opts.maxStretchRatio || tts.stretchRatio < opts.maxShrinkRatio ? 'error' : 'warning',
                    message: `Duration mismatch: target ${tts.targetDurationMs}ms vs source ${segment.source.durationMs}ms (ratio: ${tts.stretchRatio.toFixed(3)})`,
                    detail: {
                        targetDuration: tts.targetDurationMs,
                        sourceDuration: segment.source.durationMs,
                        stretchRatio: tts.stretchRatio,
                    },
                });
            }
            if (tts.stretchRatio > opts.maxStretchRatio) {
                issues.push({
                    type: 'overflow',
                    segmentId: segment.id,
                    index: i,
                    severity: 'error',
                    message: `Stretch ratio ${tts.stretchRatio.toFixed(3)} exceeds maximum ${opts.maxStretchRatio}`,
                    detail: { stretchRatio: tts.stretchRatio, maxAllowed: opts.maxStretchRatio },
                });
            }
            if (sub) {
                if (Math.abs(sub.startTimeMs - segment.source.startTimeMs) > opts.overlapToleranceMs) {
                    issues.push({
                        type: 'timing_mismatch',
                        segmentId: segment.id,
                        index: i,
                        severity: 'warning',
                        message: `Subtitle start time mismatch`,
                    });
                }
            }
            if (i > 0) {
                const prevSegment = timeline.segments[i - 1];
                const prevTts = prevSegment.tts[language];
                if (prevTts) {
                    const prevEnd = prevSegment.source.startTimeMs + prevTts.targetDurationMs;
                    const gap = segment.source.startTimeMs - prevEnd;
                    if (gap > opts.gapToleranceMs) {
                        issues.push({
                            type: 'gap',
                            segmentId: segment.id,
                            index: i,
                            severity: 'warning',
                            message: `Gap of ${gap}ms between segments ${i - 1} and ${i}`,
                            detail: { gap },
                        });
                    }
                    else if (gap < -opts.overlapToleranceMs) {
                        issues.push({
                            type: 'overlap',
                            segmentId: segment.id,
                            index: i,
                            severity: 'error',
                            message: `Overlap of ${Math.abs(gap)}ms between segments ${i - 1} and ${i}`,
                            detail: { overlap: Math.abs(gap) },
                        });
                    }
                }
            }
            cumulativeEnd = segment.source.startTimeMs + (tts?.targetDurationMs ?? segment.source.durationMs);
        }
        const totalErrorDuration = cumulativeEnd - (timeline.durationMs || 0);
        if (Math.abs(totalErrorDuration) > opts.gapToleranceMs * 2) {
            issues.unshift({
                type: 'timing_mismatch',
                segmentId: 'timeline',
                index: -1,
                severity: Math.abs(totalErrorDuration) > timeline.durationMs * 0.05 ? 'error' : 'warning',
                message: `Total timeline duration mismatch: ${totalErrorDuration > 0 ? '+' : ''}${totalErrorDuration}ms`,
            });
        }
        return {
            valid: !issues.some(i => i.severity === 'error'),
            issues,
        };
    }
}
exports.TimelineAligner = TimelineAligner;
function propagateTimestamps(source, target) {
    return {
        ...target,
        startTimeMs: source.startTimeMs,
        endTimeMs: source.endTimeMs,
    };
}
function mergeWordTimestamps(words, maxGapMs = 150) {
    if (words.length === 0)
        return [];
    const result = [];
    let currentGroup = {
        startTimeMs: words[0].startTimeMs,
        endTimeMs: words[0].endTimeMs,
        words: [words[0].word],
    };
    for (let i = 1; i < words.length; i++) {
        const gap = words[i].startTimeMs - currentGroup.endTimeMs;
        if (gap <= maxGapMs) {
            currentGroup.endTimeMs = words[i].endTimeMs;
            currentGroup.words.push(words[i].word);
        }
        else {
            result.push(currentGroup);
            currentGroup = {
                startTimeMs: words[i].startTimeMs,
                endTimeMs: words[i].endTimeMs,
                words: [words[i].word],
            };
        }
    }
    result.push(currentGroup);
    return result;
}
//# sourceMappingURL=timeline-aligner.js.map