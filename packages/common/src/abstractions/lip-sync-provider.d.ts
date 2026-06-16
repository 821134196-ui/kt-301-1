import type { LipSyncSegmentResult } from '../types/timeline';
import type { LanguageCode, MediaFormat } from '../types/domain';
import type { LipSyncProviderConfig, ModelCallMetrics } from '../types/models';
export type LipSyncQuality = 'fast' | 'balanced' | 'high';
export interface LipSyncOptions {
    quality?: LipSyncQuality;
    resolution?: {
        width: number;
        height: number;
    };
    fps?: number;
    includeAudio?: boolean;
    faceDetectionConfidence?: number;
    mouthOpenThreshold?: number;
    referenceFaceImageUrl?: string;
    preserveBackground?: boolean;
    outputFormat?: MediaFormat;
    hardwareAcceleration?: boolean;
}
export interface LipSyncSegmentInput {
    segmentId: string;
    videoClipUrl: string;
    audioClipUrl: string;
    startTimeMs: number;
    endTimeMs: number;
    language?: LanguageCode;
    speakerId?: string;
}
export interface LipSyncBatchResult {
    results: LipSyncSegmentResult[];
    compositeVideoUrl?: string;
    overallQualityScore: number;
    metrics: ModelCallMetrics[];
    warnings: string[];
}
export interface LipSyncQualityReport {
    overallScore: number;
    psnr?: number;
    ssim?: number;
    lipSyncConfidence: number;
    perSegment: Array<{
        segmentId: string;
        score: number;
        issues: string[];
    }>;
    suggestions: string[];
}
export declare abstract class LipSyncProvider {
    abstract readonly providerId: string;
    abstract readonly providerName: string;
    abstract readonly config: LipSyncProviderConfig;
    abstract sync(taskId: string, videoUrl: string, audioUrl: string, segments: LipSyncSegmentInput[], options?: LipSyncOptions): Promise<LipSyncBatchResult>;
    abstract syncSegment(taskId: string, videoClipUrl: string, audioClipUrl: string, options?: LipSyncOptions): Promise<{
        syncedVideoUrl: string;
        qualityScore: number;
        confidence: number;
        durationMs: number;
    }>;
    abstract evaluateQuality(taskId: string, syncedVideoUrl: string, originalVideoUrl?: string): Promise<LipSyncQualityReport>;
    abstract getSupportedResolutions(): Promise<Array<{
        width: number;
        height: number;
    }>>;
    abstract checkHealth(): Promise<{
        healthy: boolean;
        latencyMs?: number;
        message?: string;
    }>;
    abstract estimateCost(videoDurationMs: number, options?: LipSyncOptions): Promise<number>;
}
export declare function calculateLipSyncQualityScore(confidence: number, psnr?: number, ssim?: number): number;
export declare class StubLipSyncProvider extends LipSyncProvider {
    readonly providerId = "stub-lipsync";
    readonly providerName = "Stub Lip Sync Provider (Wav2Lip-like)";
    readonly config: LipSyncProviderConfig;
    sync(taskId: string, videoUrl: string, _audioUrl: string, segments: LipSyncSegmentInput[], options?: LipSyncOptions): Promise<LipSyncBatchResult>;
    syncSegment(taskId: string, _videoClipUrl: string, _audioClipUrl: string, options?: LipSyncOptions): Promise<{
        syncedVideoUrl: string;
        qualityScore: number;
        confidence: number;
        durationMs: number;
    }>;
    evaluateQuality(_taskId: string, _syncedVideoUrl: string, _originalVideoUrl?: string): Promise<LipSyncQualityReport>;
    getSupportedResolutions(): Promise<Array<{
        width: number;
        height: number;
    }>>;
    checkHealth(): Promise<{
        healthy: boolean;
        latencyMs?: number;
        message?: string;
    }>;
    estimateCost(videoDurationMs: number, options?: LipSyncOptions): Promise<number>;
}
