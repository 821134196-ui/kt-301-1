export type LanguageCode =
  | 'zh-CN'
  | 'zh-TW'
  | 'en-US'
  | 'en-GB'
  | 'ja-JP'
  | 'ko-KR'
  | 'fr-FR'
  | 'de-DE'
  | 'es-ES'
  | 'pt-BR'
  | 'ru-RU'
  | 'ar-SA'
  | 'hi-IN'
  | 'th-TH'
  | 'vi-VN'
  | 'id-ID';

export type PricingTierPlan = 'free' | 'basic' | 'pro' | 'enterprise';

export interface SceneFrame {
  id: string;
  videoId: string;
  index: number;
  timestampMs: number;
  imageUrl: string;
  isSceneChange: boolean;
  confidence?: number;
}

export const SUPPORTED_LANGUAGES: LanguageCode[] = [
  'zh-CN', 'zh-TW', 'en-US', 'en-GB', 'ja-JP', 'ko-KR',
  'fr-FR', 'de-DE', 'es-ES', 'pt-BR', 'ru-RU', 'ar-SA',
  'hi-IN', 'th-TH', 'vi-VN', 'id-ID'
];

export type DubbedSegment = {
  segmentId: string;
  startTimeMs: number;
  endTimeMs: number;
  audioUrl: string;
  language: LanguageCode;
  speakerId?: string;
};

export type SubtitleEntry = {
  id: string;
  index: number;
  startTimeMs: number;
  endTimeMs: number;
  text: string;
  language: LanguageCode;
  styleId?: string;
};

export type MediaFormat = 'mp4' | 'mov' | 'avi' | 'mkv' | 'webm' | 'flv' | 'wmv';
export type AudioFormat = 'wav' | 'mp3' | 'aac' | 'flac' | 'ogg';
export type SubtitleFormat = 'srt' | 'vtt' | 'ass';
export type ImageFormat = 'jpg' | 'png' | 'bmp';

export interface Tenant {
  id: string;
  name: string;
  plan: PricingTierPlan;
  maxConcurrentTasks: number;
  priority: number;
  quotaMinutes: number;
  usedMinutes: number;
  createdAt: Date;
  features: string[];
}

export interface User {
  id: string;
  tenantId: string;
  email: string;
  name: string;
  role: 'owner' | 'admin' | 'editor' | 'reviewer' | 'viewer';
  permissions: string[];
}

export interface SourceVideo {
  id: string;
  tenantId: string;
  userId: string;
  fileName: string;
  originalUrl: string;
  transcodedUrl: string;
  format: MediaFormat;
  durationMs: number;
  resolution: { width: number; height: number };
  fps: number;
  bitrate: number;
  audioCodec: string;
  videoCodec: string;
  audioTrackUrl: string;
  audioFormat: AudioFormat;
  audioSampleRate: number;
  audioChannels: number;
  sizeBytes: number;
  createdAt: Date;
  metadata: Record<string, unknown>;
}

export interface Speaker {
  id: string;
  videoId: string;
  name?: string;
  embedding?: number[];
  gender?: 'male' | 'female' | 'unknown';
  language?: LanguageCode;
  segments: string[];
}

export type SegmentType = 'sentence' | 'scene' | 'paragraph';

export interface MediaSegment {
  id: string;
  videoId: string;
  index: number;
  type: SegmentType;
  startTimeMs: number;
  endTimeMs: number;
  durationMs: number;
  speakerId?: string;
  audioClipUrl?: string;
  videoClipUrl?: string;
  sceneDetected?: boolean;
  silenceThreshold?: number;
}

export interface TermEntry {
  id: string;
  tenantId: string;
  source: string;
  target: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  caseSensitive: boolean;
  doNotTranslate: boolean;
  domain?: string;
  createdAt: Date;
}

export interface Glossary {
  id: string;
  tenantId: string;
  name: string;
  sourceLang: LanguageCode;
  targetLangs: LanguageCode[];
  terms: TermEntry[];
  createdAt: Date;
}

export interface TTSSpeakerProfile {
  id: string;
  name: string;
  language: LanguageCode;
  gender: 'male' | 'female' | 'neutral';
  voiceId: string;
  description?: string;
  sampleRate: number;
  styles?: string[];
}

export interface DubbingTrack {
  id: string;
  taskId: string;
  language: LanguageCode;
  speakerProfiles: Record<string, TTSSpeakerProfile>;
  audioUrl: string;
  format: AudioFormat;
  sampleRate: number;
  channels: number;
  durationMs: number;
  segments: DubbedSegment[];
  createdAt: Date;
}

export interface LipSyncResult {
  id: string;
  taskId: string;
  language: LanguageCode;
  videoUrl: string;
  qualityScore: number;
  details: {
    psnr?: number;
    ssim?: number;
    lipSyncConfidence?: number;
  };
  warningMessages?: string[];
  createdAt: Date;
}

export interface SubtitleTrack {
  id: string;
  taskId: string;
  language: LanguageCode;
  format: SubtitleFormat;
  contentUrl: string;
  style?: SubtitleStyle;
  burnedInVideoUrl?: string;
  entries: SubtitleEntry[];
  createdAt: Date;
}

export interface SubtitleStyle {
  fontFamily: string;
  fontSize: number;
  primaryColor: string;
  outlineColor: string;
  backColor: string;
  bold: boolean;
  italic: boolean;
  alignment: number;
  outline: number;
  shadow: number;
  marginV: number;
  marginH: number;
}
