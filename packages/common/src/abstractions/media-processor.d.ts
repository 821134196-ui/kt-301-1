import type { MediaSegment, Speaker, SourceVideo, AudioFormat, MediaFormat } from '../types/domain';
import type { SegmentType } from '../types/domain';
import type { MediaProcessorConfig, ModelCallMetrics } from '../types/models';
export interface UploadOptions {
    maxSizeBytes?: number;
    allowedFormats?: MediaFormat[];
    autoTranscode?: boolean;
    storageClass?: 'standard' | 'infrequent' | 'archive';
    metadata?: Record<string, string>;
}
export interface TranscodeOptions {
    targetFormat?: MediaFormat;
    resolution?: {
        width: number;
        height: number;
    };
    bitrate?: number;
    fps?: number;
    videoCodec?: string;
    audioCodec?: string;
    audioBitrate?: number;
    preset?: 'ultrafast' | 'fast' | 'medium' | 'slow';
    crf?: number;
    twoPass?: boolean;
}
export interface AudioExtractOptions {
    format?: AudioFormat;
    sampleRate?: number;
    channels?: number;
    bitrate?: number;
    normalize?: boolean;
    noiseReduction?: boolean;
    trackIndex?: number;
}
export interface SegmentOptions {
    strategy: SegmentType;
    minDurationMs?: number;
    maxDurationMs?: number;
    silenceThresholdDb?: number;
    minSilenceDurationMs?: number;
    sceneChangeThreshold?: number;
    forceEvenSplits?: boolean;
}
export interface SpeakerDiarizationOptions {
    numSpeakers?: number;
    maxSpeakers?: number;
    minSegmentsPerSpeaker?: number;
    embeddingModel?: string;
    clusteringMethod?: 'agglomerative' | 'kmeans' | 'spectral';
}
export interface MediaUploadResult {
    fileId: string;
    originalUrl: string;
    fileName: string;
    sizeBytes: number;
    format: MediaFormat;
    checksum?: string;
    uploadedAt: Date;
}
export interface TranscodeResult {
    fileId: string;
    originalUrl: string;
    transcodedUrl: string;
    format: MediaFormat;
    durationMs: number;
    resolution: {
        width: number;
        height: number;
    };
    fps: number;
    bitrate: number;
    videoCodec: string;
    audioCodec: string;
    audioSampleRate: number;
    audioChannels: number;
    sizeBytes: number;
    metrics: ModelCallMetrics;
}
export interface AudioExtractResult {
    fileId: string;
    videoId: string;
    audioUrl: string;
    format: AudioFormat;
    sampleRate: number;
    channels: number;
    bitrate: number;
    durationMs: number;
    sizeBytes: number;
    metrics: ModelCallMetrics;
}
export interface SegmentResult {
    videoId: string;
    segments: MediaSegment[];
    audioClipUrls: Record<string, string>;
    videoClipUrls: Record<string, string>;
    metrics: ModelCallMetrics;
}
export interface SpeakerDiarizationResult {
    videoId: string;
    speakers: Speaker[];
    segmentAssignments: Record<string, string>;
    metrics: ModelCallMetrics;
}
export interface VideoInfo {
    format: MediaFormat;
    durationMs: number;
    resolution: {
        width: number;
        height: number;
    };
    fps: number;
    bitrate: number;
    videoCodec: string;
    videoBitrate: number;
    audioCodec: string;
    audioBitrate: number;
    audioSampleRate: number;
    audioChannels: number;
    sizeBytes: number;
    hasAudio: boolean;
    hasVideo: boolean;
    metadata: Record<string, unknown>;
}
export declare abstract class MediaProcessor {
    abstract readonly providerId: string;
    abstract readonly providerName: string;
    abstract readonly config: MediaProcessorConfig;
    abstract upload(taskId: string, file: {
        name: string;
        data: Buffer | ReadableStream;
        size: number;
    }, options?: UploadOptions): Promise<MediaUploadResult>;
    abstract getVideoInfo(taskId: string, videoUrl: string): Promise<VideoInfo>;
    abstract transcode(taskId: string, sourceVideoUrl: string, options?: TranscodeOptions): Promise<TranscodeResult>;
    abstract extractAudio(taskId: string, sourceVideoUrl: string, options?: AudioExtractOptions): Promise<AudioExtractResult>;
    abstract segmentMedia(taskId: string, video: SourceVideo, options?: SegmentOptions): Promise<SegmentResult>;
    abstract diarizeSpeakers(taskId: string, audioUrl: string, segments: MediaSegment[], options?: SpeakerDiarizationOptions): Promise<SpeakerDiarizationResult>;
    abstract extractSceneFrames(taskId: string, videoUrl: string, timestampsMs: number[]): Promise<Array<{
        timestampMs: number;
        frameUrl: string;
        confidence: number;
    }>>;
    abstract compositeVideo(taskId: string, params: {
        videoTracks: Array<{
            url: string;
            startTimeMs: number;
            durationMs: number;
        }>;
        audioTracks: Array<{
            url: string;
            startTimeMs: number;
            durationMs: number;
            volume?: number;
        }>;
        subtitleTracks?: Array<{
            url: string;
            format: string;
            style?: Record<string, unknown>;
        }>;
        outputFormat?: MediaFormat;
        resolution?: {
            width: number;
            height: number;
        };
        fps?: number;
    }): Promise<{
        compositeUrl: string;
        durationMs: number;
        sizeBytes: number;
    }>;
    abstract checkHealth(): Promise<{
        healthy: boolean;
        latencyMs?: number;
        message?: string;
    }>;
    abstract estimateCost?(operation: string, params: Record<string, unknown>): Promise<number>;
}
export declare class StubMediaProcessor extends MediaProcessor {
    readonly providerId = "stub-media";
    readonly providerName = "Stub Media Processor (FFmpeg-like)";
    readonly config: MediaProcessorConfig;
    upload(taskId: string, file: {
        name: string;
        data: Buffer | ReadableStream;
        size: number;
    }, options?: UploadOptions): Promise<MediaUploadResult>;
    getVideoInfo(_taskId: string, _videoUrl: string): Promise<VideoInfo>;
    transcode(taskId: string, sourceVideoUrl: string, options?: TranscodeOptions): Promise<TranscodeResult>;
    extractAudio(taskId: string, sourceVideoUrl: string, options?: AudioExtractOptions): Promise<AudioExtractResult>;
    segmentMedia(taskId: string, video: SourceVideo, options?: SegmentOptions): Promise<SegmentResult>;
    diarizeSpeakers(taskId: string, _audioUrl: string, segments: MediaSegment[], options?: SpeakerDiarizationOptions): Promise<SpeakerDiarizationResult>;
    extractSceneFrames(taskId: string, _videoUrl: string, timestampsMs: number[]): Promise<Array<{
        timestampMs: number;
        frameUrl: string;
        confidence: number;
    }>>;
    compositeVideo(taskId: string, params: {
        videoTracks: Array<{
            url: string;
            startTimeMs: number;
            durationMs: number;
        }>;
        audioTracks: Array<{
            url: string;
            startTimeMs: number;
            durationMs: number;
            volume?: number;
        }>;
        subtitleTracks?: Array<{
            url: string;
            format: string;
            style?: Record<string, unknown>;
        }>;
        outputFormat?: MediaFormat;
        resolution?: {
            width: number;
            height: number;
        };
        fps?: number;
    }): Promise<{
        compositeUrl: string;
        durationMs: number;
        sizeBytes: number;
    }>;
    checkHealth(): Promise<{
        healthy: boolean;
        latencyMs?: number;
        message?: string;
    }>;
    estimateCost?(operation: string, _params: Record<string, unknown>): Promise<number>;
}
