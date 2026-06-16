import type { ASRResult, WordTimestamp } from '../types/timeline';
import type { LanguageCode, AudioFormat } from '../types/domain';
import type { ASRProviderConfig, ModelCallMetrics } from '../types/models';

export interface ASRTranscribeOptions {
  language?: LanguageCode;
  detectLanguage?: boolean;
  speakerDiarization?: boolean;
  numSpeakers?: number;
  wordTimestamps?: boolean;
  punctuate?: boolean;
  profanityFilter?: boolean;
  customVocabulary?: string[];
  glossaryId?: string;
  audioFormat?: AudioFormat;
  sampleRate?: number;
  channels?: number;
}

export interface ASRTranscribeResult {
  results: ASRResult[];
  detectedLanguage?: LanguageCode;
  speakers?: Array<{
    speakerId: string;
    segments: Array<{ segmentId: string; confidence: number }>;
  }>;
  words: WordTimestamp[];
  rawResponse?: unknown;
  metrics: ModelCallMetrics;
}

export abstract class ASRProvider {
  abstract readonly providerId: string;
  abstract readonly providerName: string;
  abstract readonly config: ASRProviderConfig;

  abstract transcribe(
    taskId: string,
    audioUrl: string,
    segmentTimestamps: Array<{ segmentId: string; startTimeMs: number; endTimeMs: number }>,
    options?: ASRTranscribeOptions
  ): Promise<ASRTranscribeResult>;

  abstract transcribeFile(
    taskId: string,
    audioUrl: string,
    options?: ASRTranscribeOptions
  ): Promise<ASRTranscribeResult>;

  abstract getSupportedLanguages(): Promise<LanguageCode[]>;

  abstract checkHealth(): Promise<{ healthy: boolean; latencyMs?: number; message?: string }>;

  abstract estimateCost(audioDurationMs: number, options?: ASRTranscribeOptions): Promise<number>;
}

export class StubASRProvider extends ASRProvider {
  readonly providerId = 'stub-asr';
  readonly providerName = 'Stub ASR Provider';
  readonly config: ASRProviderConfig = {
    providerId: 'stub-asr',
    providerName: 'Stub ASR',
    type: 'asr',
    enabled: true,
    priority: 100,
    supportedLanguages: ['zh-CN', 'en-US', 'ja-JP'],
    wordTimestampSupport: true,
    speakerDiarizationSupport: true,
  };

  private sampleTexts: Record<string, string[]> = {
    'zh-CN': [
      '欢迎来到我们的在线学习平台。',
      '今天我们将学习人工智能的基础知识。',
      '首先，让我们了解什么是机器学习。',
      '机器学习是人工智能的一个重要分支。',
      '它使计算机能够从数据中学习。',
    ],
    'en-US': [
      'Welcome to our online learning platform.',
      'Today we will learn the fundamentals of artificial intelligence.',
      'First, let us understand what machine learning is.',
      'Machine learning is an important branch of artificial intelligence.',
      'It enables computers to learn from data.',
    ],
    'ja-JP': [
      'オンライン学習プラットフォームへようこそ。',
      '今日は人工知能の基礎を学びます。',
      'まず、機械学習とは何かを理解しましょう。',
      '機械学習は人工知能の重要な分野です。',
      'データから学習することを可能にします。',
    ],
  };

  async transcribe(
    taskId: string,
    _audioUrl: string,
    segmentTimestamps: Array<{ segmentId: string; startTimeMs: number; endTimeMs: number }>,
    options?: ASRTranscribeOptions
  ): Promise<ASRTranscribeResult> {
    const language = options?.language ?? 'en-US';
    const startTime = Date.now();

    const texts = this.sampleTexts[language] ?? this.sampleTexts['en-US'];
    const results: ASRResult[] = [];
    const allWords: WordTimestamp[] = [];

    for (let i = 0; i < segmentTimestamps.length; i++) {
      const seg = segmentTimestamps[i];
      const text = texts[i % texts.length];
      const durationMs = seg.endTimeMs - seg.startTimeMs;
      const words = this.generateWordTimestamps(text, seg.startTimeMs, durationMs, language);

      allWords.push(...words);

      results.push({
        id: `asr_${seg.segmentId}`,
        segmentId: seg.segmentId,
        text,
        language,
        confidence: 0.85 + Math.random() * 0.15,
        words,
        startTimeMs: seg.startTimeMs,
        endTimeMs: seg.endTimeMs,
        durationMs,
        provider: this.providerId,
      });
    }

    const endTime = Date.now();
    const totalDurationMs = segmentTimestamps.reduce(
      (acc, s) => acc + (s.endTimeMs - s.startTimeMs),
      0
    );

    return {
      results,
      detectedLanguage: language,
      speakers: options?.speakerDiarization
        ? [{ speakerId: 'spk_0', segments: segmentTimestamps.map(s => ({ segmentId: s.segmentId, confidence: 0.9 })) }]
        : undefined,
      words: allWords,
      metrics: {
        providerId: this.providerId,
        taskId,
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        durationMs: endTime - startTime,
        secondsOfAudio: totalDurationMs / 1000,
        success: true,
        retryCount: 0,
      },
    };
  }

  async transcribeFile(
    taskId: string,
    audioUrl: string,
    options?: ASRTranscribeOptions
  ): Promise<ASRTranscribeResult> {
    const pseudoSegments = [
      { segmentId: 'seg_0', startTimeMs: 0, endTimeMs: 5000 },
      { segmentId: 'seg_1', startTimeMs: 5000, endTimeMs: 10000 },
      { segmentId: 'seg_2', startTimeMs: 10000, endTimeMs: 15000 },
    ];
    return this.transcribe(taskId, audioUrl, pseudoSegments, options);
  }

  async getSupportedLanguages(): Promise<LanguageCode[]> {
    return this.config.supportedLanguages as LanguageCode[];
  }

  async checkHealth(): Promise<{ healthy: boolean; latencyMs?: number; message?: string }> {
    return { healthy: true, latencyMs: 5 };
  }

  async estimateCost(audioDurationMs: number, _options?: ASRTranscribeOptions): Promise<number> {
    return audioDurationMs / 1000 / 60 * 0.015;
  }

  private generateWordTimestamps(
    text: string,
    startTimeMs: number,
    durationMs: number,
    language: string
  ): WordTimestamp[] {
    const words = language.startsWith('zh') || language.startsWith('ja')
      ? text.split('')
      : text.split(/\s+/).filter(Boolean);

    if (words.length === 0) return [];

    const avgWordDuration = durationMs / words.length;
    const result: WordTimestamp[] = [];

    for (let i = 0; i < words.length; i++) {
      result.push({
        word: words[i],
        startTimeMs: startTimeMs + i * avgWordDuration,
        endTimeMs: startTimeMs + (i + 1) * avgWordDuration,
        confidence: 0.8 + Math.random() * 0.2,
      });
    }
    return result;
  }
}
