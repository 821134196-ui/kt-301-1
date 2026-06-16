import type { TTSAudioSegment } from '../types/timeline';
import type { LanguageCode, AudioFormat, TTSSpeakerProfile } from '../types/domain';
import type { TTSProviderConfig, ModelCallMetrics } from '../types/models';

export interface TTSSynthesizeOptions {
  voiceId?: string;
  speakerId?: string;
  speed?: number;
  pitch?: number;
  emotion?: string;
  style?: string;
  outputFormat?: AudioFormat;
  sampleRate?: number;
  channels?: number;
  targetDurationMs?: number;
  maxStretchRatio?: number;
}

export interface TTSSynthesizeSegment {
  segmentId: string;
  text: string;
  language: LanguageCode;
  startTimeMs: number;
  endTimeMs: number;
  translationResultId?: string;
}

export interface TTSBatchResult {
  segments: TTSAudioSegment[];
  metrics: ModelCallMetrics[];
  totalDurationMs: number;
}

export abstract class TTSProvider {
  abstract readonly providerId: string;
  abstract readonly providerName: string;
  abstract readonly config: TTSProviderConfig;

  abstract synthesize(
    taskId: string,
    segments: TTSSynthesizeSegment[],
    options?: TTSSynthesizeOptions
  ): Promise<TTSBatchResult>;

  abstract synthesizeSingle(
    taskId: string,
    text: string,
    language: LanguageCode,
    options?: TTSSynthesizeOptions
  ): Promise<{
    audioUrl: string;
    durationMs: number;
    sampleRate: number;
    format: AudioFormat;
  }>;

  abstract listVoices(language?: LanguageCode): Promise<TTSSpeakerProfile[]>;

  abstract getVoice(voiceId: string): Promise<TTSSpeakerProfile | null>;

  abstract estimateDuration(
    text: string,
    language: LanguageCode,
    options?: TTSSynthesizeOptions
  ): Promise<number>;

  abstract checkHealth(): Promise<{ healthy: boolean; latencyMs?: number; message?: string }>;

  abstract estimateCost(characters: number, language: LanguageCode, voiceId?: string): Promise<number>;
}

export function adjustTTSDuration(
  originalDuration: number,
  targetDuration: number,
  maxStretchRatio: number = 1.4,
  maxShrinkRatio: number = 0.7
): { adjustedDuration: number; stretchRatio: number; overflow: boolean } {
  if (targetDuration <= 0) {
    return { adjustedDuration: originalDuration, stretchRatio: 1, overflow: false };
  }

  const rawRatio = originalDuration / targetDuration;
  let adjustedDuration = targetDuration;
  let stretchRatio = rawRatio;
  let overflow = false;

  if (rawRatio > maxStretchRatio) {
    adjustedDuration = originalDuration / maxStretchRatio;
    stretchRatio = maxStretchRatio;
    overflow = true;
  } else if (rawRatio < maxShrinkRatio) {
    adjustedDuration = originalDuration / maxShrinkRatio;
    stretchRatio = maxShrinkRatio;
    overflow = true;
  }

  return {
    adjustedDuration,
    stretchRatio: originalDuration / adjustedDuration,
    overflow,
  };
}

export class StubTTSProvider extends TTSProvider {
  readonly providerId = 'stub-tts';
  readonly providerName = 'Stub TTS Provider';
  readonly config: TTSProviderConfig = {
    providerId: 'stub-tts',
    providerName: 'Stub TTS',
    type: 'tts',
    enabled: true,
    priority: 100,
    supportedLanguages: ['zh-CN', 'en-US', 'ja-JP', 'ko-KR'],
    supportedVoices: [
      { voiceId: 'zh-female-1', name: 'Xiaoyi', language: 'zh-CN', gender: 'female', styles: ['neutral', 'happy', 'sad'] },
      { voiceId: 'zh-male-1', name: 'Yunxi', language: 'zh-CN', gender: 'male', styles: ['neutral', 'serious'] },
      { voiceId: 'en-female-1', name: 'Jenny', language: 'en-US', gender: 'female', styles: ['neutral', 'friendly'] },
      { voiceId: 'en-male-1', name: 'Guy', language: 'en-US', gender: 'male', styles: ['neutral', 'professional'] },
      { voiceId: 'ja-female-1', name: 'Nanami', language: 'ja-JP', gender: 'female' },
      { voiceId: 'ko-female-1', name: 'Sunhi', language: 'ko-KR', gender: 'female' },
    ],
    emotionSupport: true,
    speedControl: { min: 0.5, max: 2.0, step: 0.1 },
    pitchControl: { min: -12, max: 12, step: 1 },
    sampleRates: [16000, 22050, 44100],
  };

  private charDurationMap: Record<string, number> = {
    'zh-CN': 180,
    'zh-TW': 180,
    'en-US': 75,
    'en-GB': 75,
    'ja-JP': 150,
    'ko-KR': 140,
    'fr-FR': 80,
    'de-DE': 80,
    'es-ES': 80,
  };

  async synthesize(
    taskId: string,
    segments: TTSSynthesizeSegment[],
    options?: TTSSynthesizeOptions
  ): Promise<TTSBatchResult> {
    const results: TTSAudioSegment[] = [];
    const metrics: ModelCallMetrics[] = [];
    let totalDurationMs = 0;
    let totalCharacters = 0;

    for (const seg of segments) {
      const callStart = Date.now();
      const baseDuration = this.estimateTextDuration(seg.text, seg.language);
      const speedFactor = options?.speed ?? 1;
      const originalDurationMs = Math.round(baseDuration / speedFactor);

      const targetDuration = seg.endTimeMs - seg.startTimeMs;
      const adjustment = adjustTTSDuration(
        originalDurationMs,
        targetDuration,
        options?.maxStretchRatio
      );

      const voiceId = options?.voiceId ?? this.getDefaultVoice(seg.language);
      const outputFormat: AudioFormat = options?.outputFormat ?? 'mp3';

      results.push({
        id: `tts_${seg.segmentId}_${seg.language}`,
        translationResultId: seg.translationResultId ?? '',
        segmentId: seg.segmentId,
        text: seg.text,
        language: seg.language,
        speakerId: options?.speakerId,
        voiceId,
        audioUrl: `stub://tts/${taskId}/${seg.segmentId}_${seg.language}.${outputFormat}`,
        format: outputFormat,
        sampleRate: options?.sampleRate ?? 22050,
        channels: options?.channels ?? 1,
        originalDurationMs,
        targetDurationMs: adjustment.adjustedDuration,
        stretchRatio: adjustment.stretchRatio,
        emotion: options?.emotion,
        speed: speedFactor,
        pitch: options?.pitch ?? 0,
        startTimeMs: seg.startTimeMs,
        endTimeMs: seg.startTimeMs + adjustment.adjustedDuration,
        provider: this.providerId,
      });

      totalDurationMs += adjustment.adjustedDuration;
      totalCharacters += seg.text.length;

      metrics.push({
        providerId: this.providerId,
        taskId,
        startTime: new Date(callStart),
        endTime: new Date(callStart + 50),
        durationMs: 50,
        characters: seg.text.length,
        secondsOfAudio: adjustment.adjustedDuration / 1000,
        success: true,
        retryCount: 0,
      });
    }

    return {
      segments: results,
      metrics,
      totalDurationMs,
    };
  }

  async synthesizeSingle(
    taskId: string,
    text: string,
    language: LanguageCode,
    options?: TTSSynthesizeOptions
  ): Promise<{ audioUrl: string; durationMs: number; sampleRate: number; format: AudioFormat }> {
    const baseDuration = this.estimateTextDuration(text, language);
    const speedFactor = options?.speed ?? 1;
    const durationMs = Math.round(baseDuration / speedFactor);
    const outputFormat: AudioFormat = options?.outputFormat ?? 'mp3';

    return {
      audioUrl: `stub://tts/${taskId}/single_${Date.now()}.${outputFormat}`,
      durationMs,
      sampleRate: options?.sampleRate ?? 22050,
      format: outputFormat,
    };
  }

  async listVoices(language?: LanguageCode): Promise<TTSSpeakerProfile[]> {
    const voices = this.config.supportedVoices as TTSSpeakerProfile[];
    return language ? voices.filter(v => v.language === language) : voices;
  }

  async getVoice(voiceId: string): Promise<TTSSpeakerProfile | null> {
    const voice = this.config.supportedVoices.find(v => v.voiceId === voiceId);
    return (voice as TTSSpeakerProfile) ?? null;
  }

  async estimateDuration(text: string, language: LanguageCode, options?: TTSSynthesizeOptions): Promise<number> {
    const base = this.estimateTextDuration(text, language);
    const speedFactor = options?.speed ?? 1;
    return Math.round(base / speedFactor);
  }

  async checkHealth(): Promise<{ healthy: boolean; latencyMs?: number; message?: string }> {
    return { healthy: true, latencyMs: 15 };
  }

  async estimateCost(characters: number, _language: LanguageCode, _voiceId?: string): Promise<number> {
    return characters / 1000000 * 16;
  }

  private estimateTextDuration(text: string, language: LanguageCode): number {
    const perChar = this.charDurationMap[language] ?? 80;
    const effectiveChars = language.startsWith('zh') || language.startsWith('ja') || language.startsWith('ko')
      ? text.replace(/[\s，。、！？（）、,.!?()]/g, '').length
      : text.split(/\s+/).filter(Boolean).length * 5;
    return effectiveChars * perChar;
  }

  private getDefaultVoice(language: LanguageCode): string {
    const voice = this.config.supportedVoices.find(v => v.language === language);
    return voice?.voiceId ?? 'en-female-1';
  }
}
