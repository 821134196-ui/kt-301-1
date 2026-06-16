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
  resolution?: { width: number; height: number };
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
  resolution: { width: number; height: number };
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
  resolution: { width: number; height: number };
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

export abstract class MediaProcessor {
  abstract readonly providerId: string;
  abstract readonly providerName: string;
  abstract readonly config: MediaProcessorConfig;

  abstract upload(
    taskId: string,
    file: { name: string; data: Buffer | ReadableStream; size: number },
    options?: UploadOptions
  ): Promise<MediaUploadResult>;

  abstract getVideoInfo(taskId: string, videoUrl: string): Promise<VideoInfo>;

  abstract transcode(
    taskId: string,
    sourceVideoUrl: string,
    options?: TranscodeOptions
  ): Promise<TranscodeResult>;

  abstract extractAudio(
    taskId: string,
    sourceVideoUrl: string,
    options?: AudioExtractOptions
  ): Promise<AudioExtractResult>;

  abstract segmentMedia(
    taskId: string,
    video: SourceVideo,
    options?: SegmentOptions
  ): Promise<SegmentResult>;

  abstract diarizeSpeakers(
    taskId: string,
    audioUrl: string,
    segments: MediaSegment[],
    options?: SpeakerDiarizationOptions
  ): Promise<SpeakerDiarizationResult>;

  abstract extractSceneFrames(
    taskId: string,
    videoUrl: string,
    timestampsMs: number[]
  ): Promise<Array<{ timestampMs: number; frameUrl: string; confidence: number }>>;

  abstract compositeVideo(
    taskId: string,
    params: {
      videoTracks: Array<{ url: string; startTimeMs: number; durationMs: number }>;
      audioTracks: Array<{ url: string; startTimeMs: number; durationMs: number; volume?: number }>;
      subtitleTracks?: Array<{ url: string; format: string; style?: Record<string, unknown> }>;
      outputFormat?: MediaFormat;
      resolution?: { width: number; height: number };
      fps?: number;
    }
  ): Promise<{ compositeUrl: string; durationMs: number; sizeBytes: number }>;

  abstract checkHealth(): Promise<{ healthy: boolean; latencyMs?: number; message?: string }>;

  abstract estimateCost?(operation: string, params: Record<string, unknown>): Promise<number>;
}

export class StubMediaProcessor extends MediaProcessor {
  readonly providerId = 'stub-media';
  readonly providerName = 'Stub Media Processor (FFmpeg-like)';
  readonly config: MediaProcessorConfig = {
    providerId: 'stub-media',
    providerName: 'Stub FFmpeg',
    type: 'media',
    enabled: true,
    priority: 100,
    supportedInputFormats: ['mp4', 'mov', 'avi', 'mkv', 'webm', 'flv'],
    supportedOutputFormats: ['mp4', 'mov', 'webm'],
    hardwareAcceleration: true,
  };

  async upload(
    taskId: string,
    file: { name: string; data: Buffer | ReadableStream; size: number },
    options?: UploadOptions
  ): Promise<MediaUploadResult> {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'mp4';

    return {
      fileId: `media_${taskId}_${Date.now()}`,
      originalUrl: `stub://storage/${taskId}/uploads/${file.name}`,
      fileName: file.name,
      sizeBytes: file.size,
      format: ext as MediaFormat,
      uploadedAt: new Date(),
    };
  }

  async getVideoInfo(_taskId: string, _videoUrl: string): Promise<VideoInfo> {
    return {
      format: 'mp4',
      durationMs: 90000,
      resolution: { width: 1920, height: 1080 },
      fps: 30,
      bitrate: 5000000,
      videoCodec: 'h264',
      videoBitrate: 4500000,
      audioCodec: 'aac',
      audioBitrate: 128000,
      audioSampleRate: 44100,
      audioChannels: 2,
      sizeBytes: 56250000,
      hasAudio: true,
      hasVideo: true,
      metadata: {},
    };
  }

  async transcode(
    taskId: string,
    sourceVideoUrl: string,
    options?: TranscodeOptions
  ): Promise<TranscodeResult> {
    const startTime = Date.now();
    const format = options?.targetFormat ?? 'mp4';
    const resolution = options?.resolution ?? { width: 1920, height: 1080 };

    const transcodeMs = 500;
    await new Promise(r => setTimeout(r, transcodeMs));

    return {
      fileId: `transcoded_${taskId}_${Date.now()}`,
      originalUrl: sourceVideoUrl,
      transcodedUrl: `stub://storage/${taskId}/transcoded/video.${format}`,
      format,
      durationMs: 90000,
      resolution,
      fps: options?.fps ?? 30,
      bitrate: options?.bitrate ?? 5000000,
      videoCodec: options?.videoCodec ?? 'h264',
      audioCodec: options?.audioCodec ?? 'aac',
      audioSampleRate: 44100,
      audioChannels: 2,
      sizeBytes: 56250000,
      metrics: {
        providerId: this.providerId,
        taskId,
        startTime: new Date(startTime),
        endTime: new Date(Date.now()),
        durationMs: Date.now() - startTime,
        success: true,
        retryCount: 0,
      },
    };
  }

  async extractAudio(
    taskId: string,
    sourceVideoUrl: string,
    options?: AudioExtractOptions
  ): Promise<AudioExtractResult> {
    const startTime = Date.now();
    const format = options?.format ?? 'wav';
    const sampleRate = options?.sampleRate ?? 16000;

    return {
      fileId: `audio_${taskId}_${Date.now()}`,
      videoId: taskId,
      audioUrl: `stub://storage/${taskId}/audio/track.${format}`,
      format,
      sampleRate,
      channels: options?.channels ?? 1,
      bitrate: options?.bitrate ?? 256000,
      durationMs: 90000,
      sizeBytes: Math.round((90000 / 1000) * sampleRate * 2),
      metrics: {
        providerId: this.providerId,
        taskId,
        startTime: new Date(startTime),
        endTime: new Date(Date.now()),
        durationMs: Date.now() - startTime,
        success: true,
        retryCount: 0,
      },
    };
  }

  async segmentMedia(
    taskId: string,
    video: SourceVideo,
    options?: SegmentOptions
  ): Promise<SegmentResult> {
    const startTime = Date.now();
    const strategy = options?.strategy ?? 'sentence';
    const minDuration = options?.minDurationMs ?? 1500;
    const maxDuration = options?.maxDurationMs ?? 10000;
    const totalDuration = video.durationMs;

    const avgDuration = (minDuration + maxDuration) / 2;
    const numSegments = Math.max(3, Math.ceil(totalDuration / avgDuration));

    const segments: MediaSegment[] = [];
    const audioClipUrls: Record<string, string> = {};
    const videoClipUrls: Record<string, string> = {};

    let currentTime = 0;
    const baseDuration = Math.floor(totalDuration / numSegments);

    for (let i = 0; i < numSegments; i++) {
      const isLast = i === numSegments - 1;
      const duration = isLast
        ? totalDuration - currentTime
        : baseDuration + Math.floor((Math.random() - 0.5) * baseDuration * 0.4);

      const segmentId = `seg_${taskId}_${i}`;
      const start = currentTime;
      const end = currentTime + duration;

      segments.push({
        id: segmentId,
        videoId: video.id,
        index: i,
        type: strategy,
        startTimeMs: start,
        endTimeMs: end,
        durationMs: end - start,
        audioClipUrl: `stub://storage/${taskId}/clips/audio/${segmentId}.wav`,
        videoClipUrl: `stub://storage/${taskId}/clips/video/${segmentId}.mp4`,
        sceneDetected: strategy === 'scene' && Math.random() > 0.7,
      });

      audioClipUrls[segmentId] = `stub://storage/${taskId}/clips/audio/${segmentId}.wav`;
      videoClipUrls[segmentId] = `stub://storage/${taskId}/clips/video/${segmentId}.mp4`;

      currentTime = end;
    }

    return {
      videoId: video.id,
      segments,
      audioClipUrls,
      videoClipUrls,
      metrics: {
        providerId: this.providerId,
        taskId,
        startTime: new Date(startTime),
        endTime: new Date(Date.now()),
        durationMs: Date.now() - startTime,
        success: true,
        retryCount: 0,
      },
    };
  }

  async diarizeSpeakers(
    taskId: string,
    _audioUrl: string,
    segments: MediaSegment[],
    options?: SpeakerDiarizationOptions
  ): Promise<SpeakerDiarizationResult> {
    const startTime = Date.now();
    const numSpeakers = options?.numSpeakers ?? Math.min(3, Math.max(1, Math.floor(Math.random() * 3) + 1));

    const speakers: Speaker[] = [];
    for (let i = 0; i < numSpeakers; i++) {
      speakers.push({
        id: `spk_${i}`,
        videoId: taskId,
        name: `Speaker ${i + 1}`,
        gender: Math.random() > 0.5 ? 'male' : 'female',
        segments: [],
      });
    }

    const segmentAssignments: Record<string, string> = {};
    for (const seg of segments) {
      const speakerIdx = Math.floor(Math.random() * numSpeakers);
      const speaker = speakers[speakerIdx];
      segmentAssignments[seg.id] = speaker.id;
      speaker.segments.push(seg.id);
    }

    return {
      videoId: taskId,
      speakers,
      segmentAssignments,
      metrics: {
        providerId: this.providerId,
        taskId,
        startTime: new Date(startTime),
        endTime: new Date(Date.now()),
        durationMs: Date.now() - startTime,
        success: true,
        retryCount: 0,
      },
    };
  }

  async extractSceneFrames(
    taskId: string,
    _videoUrl: string,
    timestampsMs: number[]
  ): Promise<Array<{ timestampMs: number; frameUrl: string; confidence: number }>> {
    return timestampsMs.map((ts, i) => ({
      timestampMs: ts,
      frameUrl: `stub://storage/${taskId}/frames/frame_${i}_${ts}.jpg`,
      confidence: 0.7 + Math.random() * 0.3,
    }));
  }

  async compositeVideo(
    taskId: string,
    params: {
      videoTracks: Array<{ url: string; startTimeMs: number; durationMs: number }>;
      audioTracks: Array<{ url: string; startTimeMs: number; durationMs: number; volume?: number }>;
      subtitleTracks?: Array<{ url: string; format: string; style?: Record<string, unknown> }>;
      outputFormat?: MediaFormat;
      resolution?: { width: number; height: number };
      fps?: number;
    }
  ): Promise<{ compositeUrl: string; durationMs: number; sizeBytes: number }> {
    const totalDuration = Math.max(
      ...params.videoTracks.map(t => t.startTimeMs + t.durationMs),
      ...params.audioTracks.map(t => t.startTimeMs + t.durationMs),
      0
    );
    const format = params.outputFormat ?? 'mp4';
    const resolution = params.resolution ?? { width: 1920, height: 1080 };
    const bitrate = 5000000;

    return {
      compositeUrl: `stub://storage/${taskId}/output/composite_${Date.now()}.${format}`,
      durationMs: totalDuration,
      sizeBytes: Math.round((totalDuration / 1000) * bitrate / 8),
    };
  }

  async checkHealth(): Promise<{ healthy: boolean; latencyMs?: number; message?: string }> {
    return { healthy: true, latencyMs: 5, message: 'FFmpeg available, GPU encoding ready' };
  }

  async estimateCost?(operation: string, _params: Record<string, unknown>): Promise<number> {
    const rates: Record<string, number> = {
      transcode: 0.01,
      audioExtract: 0.002,
      segment: 0.001,
      diarize: 0.005,
      composite: 0.02,
    };
    return rates[operation] ?? 0;
  }
}
