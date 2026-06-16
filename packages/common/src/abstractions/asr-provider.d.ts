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
        segments: Array<{
            segmentId: string;
            confidence: number;
        }>;
    }>;
    words: WordTimestamp[];
    rawResponse?: unknown;
    metrics: ModelCallMetrics;
}
export declare abstract class ASRProvider {
    abstract readonly providerId: string;
    abstract readonly providerName: string;
    abstract readonly config: ASRProviderConfig;
    abstract transcribe(taskId: string, audioUrl: string, segmentTimestamps: Array<{
        segmentId: string;
        startTimeMs: number;
        endTimeMs: number;
    }>, options?: ASRTranscribeOptions): Promise<ASRTranscribeResult>;
    abstract transcribeFile(taskId: string, audioUrl: string, options?: ASRTranscribeOptions): Promise<ASRTranscribeResult>;
    abstract getSupportedLanguages(): Promise<LanguageCode[]>;
    abstract checkHealth(): Promise<{
        healthy: boolean;
        latencyMs?: number;
        message?: string;
    }>;
    abstract estimateCost(audioDurationMs: number, options?: ASRTranscribeOptions): Promise<number>;
}
export declare class StubASRProvider extends ASRProvider {
    readonly providerId = "stub-asr";
    readonly providerName = "Stub ASR Provider";
    readonly config: ASRProviderConfig;
    private sampleTexts;
    transcribe(taskId: string, _audioUrl: string, segmentTimestamps: Array<{
        segmentId: string;
        startTimeMs: number;
        endTimeMs: number;
    }>, options?: ASRTranscribeOptions): Promise<ASRTranscribeResult>;
    transcribeFile(taskId: string, audioUrl: string, options?: ASRTranscribeOptions): Promise<ASRTranscribeResult>;
    getSupportedLanguages(): Promise<LanguageCode[]>;
    checkHealth(): Promise<{
        healthy: boolean;
        latencyMs?: number;
        message?: string;
    }>;
    estimateCost(audioDurationMs: number, _options?: ASRTranscribeOptions): Promise<number>;
    private generateWordTimestamps;
}
