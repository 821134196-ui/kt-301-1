import type { LipSyncSegmentResult } from '../types/timeline';
import type { LipSyncResult } from '../types/domain';
import type { LanguageCode, MediaFormat } from '../types/domain';
import type { LipSyncProviderConfig, ModelCallMetrics } from '../types/models';

export type LipSyncQuality = 'fast' | 'balanced' | 'high';

export interface LipSyncOptions {
  quality?: LipSyncQuality;
  resolution?: { width: number; height: number };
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

export abstract class LipSyncProvider {
  abstract readonly providerId: string;
  abstract readonly providerName: string;
  abstract readonly config: LipSyncProviderConfig;

  abstract sync(
    taskId: string,
    videoUrl: string,
    audioUrl: string,
    segments: LipSyncSegmentInput[],
    options?: LipSyncOptions
  ): Promise<LipSyncBatchResult>;

  abstract syncSegment(
    taskId: string,
    videoClipUrl: string,
    audioClipUrl: string,
    options?: LipSyncOptions
  ): Promise<{
    syncedVideoUrl: string;
    qualityScore: number;
    confidence: number;
    durationMs: number;
  }>;

  abstract evaluateQuality(
    taskId: string,
    syncedVideoUrl: string,
    originalVideoUrl?: string
  ): Promise<LipSyncQualityReport>;

  abstract getSupportedResolutions(): Promise<Array<{ width: number; height: number }>>;

  abstract checkHealth(): Promise<{ healthy: boolean; latencyMs?: number; message?: string }>;

  abstract estimateCost(
    videoDurationMs: number,
    options?: LipSyncOptions
  ): Promise<number>;
}

export function calculateLipSyncQualityScore(
  confidence: number,
  psnr?: number,
  ssim?: number
): number {
  let score = confidence * 0.5;

  if (psnr !== undefined) {
    const psnrScore = Math.min(1, Math.max(0, (psnr - 20) / 20));
    score += psnrScore * 0.25;
  } else {
    score += 0.2;
  }

  if (ssim !== undefined) {
    score += Math.max(0, ssim) * 0.25;
  } else {
    score += 0.2;
  }

  return Math.min(1, Math.max(0, score));
}

export class StubLipSyncProvider extends LipSyncProvider {
  readonly providerId = 'stub-lipsync';
  readonly providerName = 'Stub Lip Sync Provider (Wav2Lip-like)';
  readonly config: LipSyncProviderConfig = {
    providerId: 'stub-lipsync',
    providerName: 'Stub Wav2Lip',
    type: 'lip-sync',
    enabled: true,
    priority: 100,
    supportedFormats: ['mp4', 'mov', 'webm'],
    supportedResolutions: [
      { width: 1280, height: 720 },
      { width: 1920, height: 1080 },
      { width: 854, height: 480 },
    ],
    qualityPresets: [
      { id: 'fast', name: 'Fast', description: 'Fastest, lower quality' },
      { id: 'balanced', name: 'Balanced', description: 'Good balance of speed and quality' },
      { id: 'high', name: 'High', description: 'Best quality, slower' },
    ],
  };

  async sync(
    taskId: string,
    videoUrl: string,
    _audioUrl: string,
    segments: LipSyncSegmentInput[],
    options?: LipSyncOptions
  ): Promise<LipSyncBatchResult> {
    const startTime = Date.now();
    const results: LipSyncSegmentResult[] = [];
    const metrics: ModelCallMetrics[] = [];
    const warnings: string[] = [];
    let totalDuration = 0;
    const quality = options?.quality ?? 'balanced';

    const qualityMultiplier: Record<LipSyncQuality, number> = {
      fast: 0.7,
      balanced: 0.85,
      high: 0.95,
    };

    for (const seg of segments) {
      const callStart = Date.now();
      const durationMs = seg.endTimeMs - seg.startTimeMs;
      totalDuration += durationMs;

      const baseConfidence = (0.75 + Math.random() * 0.25) * qualityMultiplier[quality];
      const psnr = 28 + Math.random() * 10;
      const ssim = 0.8 + Math.random() * 0.2;
      const qualityScore = calculateLipSyncQualityScore(baseConfidence, psnr, ssim);

      const segWarnings: string[] = [];
      if (qualityScore < 0.7) {
        segWarnings.push('Low lip sync confidence, consider manual review');
      }
      warnings.push(...segWarnings);

      results.push({
        id: `lipsync_${seg.segmentId}`,
        ttsSegmentId: `tts_${seg.segmentId}`,
        segmentId: seg.segmentId,
        lipSyncedClipUrl: `stub://lipsync/${taskId}/${seg.segmentId}.${options?.outputFormat ?? 'mp4'}`,
        qualityScore,
        confidence: baseConfidence,
        startTimeMs: seg.startTimeMs,
        endTimeMs: seg.endTimeMs,
        provider: this.providerId,
        warnings: segWarnings,
      });

      metrics.push({
        providerId: this.providerId,
        taskId,
        startTime: new Date(callStart),
        endTime: new Date(callStart + 100),
        durationMs: 100,
        secondsOfAudio: durationMs / 1000,
        success: true,
        retryCount: 0,
      });
    }

    const avgScore = results.length > 0
      ? results.reduce((s, r) => s + r.qualityScore, 0) / results.length
      : 0;

    const endTime = Date.now();
    metrics[0] = {
      ...metrics[0],
      startTime: new Date(startTime),
      endTime: new Date(endTime),
      durationMs: endTime - startTime,
      secondsOfAudio: totalDuration / 1000,
    };

    return {
      results,
      compositeVideoUrl: `stub://lipsync/${taskId}/composite_${Date.now()}.${options?.outputFormat ?? 'mp4'}`,
      overallQualityScore: avgScore,
      metrics,
      warnings,
    };
  }

  async syncSegment(
    taskId: string,
    _videoClipUrl: string,
    _audioClipUrl: string,
    options?: LipSyncOptions
  ): Promise<{ syncedVideoUrl: string; qualityScore: number; confidence: number; durationMs: number }> {
    const quality = options?.quality ?? 'balanced';
    const confidence = 0.7 + Math.random() * 0.3;
    const qualityScore = calculateLipSyncQualityScore(confidence);

    return {
      syncedVideoUrl: `stub://lipsync/${taskId}/segment_${Date.now()}.${options?.outputFormat ?? 'mp4'}`,
      qualityScore,
      confidence,
      durationMs: 3000,
    };
  }

  async evaluateQuality(
    _taskId: string,
    _syncedVideoUrl: string,
    _originalVideoUrl?: string
  ): Promise<LipSyncQualityReport> {
    return {
      overallScore: 0.85,
      psnr: 32.5,
      ssim: 0.91,
      lipSyncConfidence: 0.88,
      perSegment: [],
      suggestions: [
        'Overall quality is good',
        'Consider using "high" quality preset for better results',
      ],
    };
  }

  async getSupportedResolutions(): Promise<Array<{ width: number; height: number }>> {
    return this.config.supportedResolutions;
  }

  async checkHealth(): Promise<{ healthy: boolean; latencyMs?: number; message?: string }> {
    return { healthy: true, latencyMs: 20, message: 'GPU available, model loaded' };
  }

  async estimateCost(
    videoDurationMs: number,
    options?: LipSyncOptions
  ): Promise<number> {
    const quality = options?.quality ?? 'balanced';
    const qualityMultiplier: Record<LipSyncQuality, number> = {
      fast: 0.03,
      balanced: 0.06,
      high: 0.12,
    };
    return (videoDurationMs / 1000 / 60) * qualityMultiplier[quality];
  }
}
