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
export declare abstract class TTSProvider {
    abstract readonly providerId: string;
    abstract readonly providerName: string;
    abstract readonly config: TTSProviderConfig;
    abstract synthesize(taskId: string, segments: TTSSynthesizeSegment[], options?: TTSSynthesizeOptions): Promise<TTSBatchResult>;
    abstract synthesizeSingle(taskId: string, text: string, language: LanguageCode, options?: TTSSynthesizeOptions): Promise<{
        audioUrl: string;
        durationMs: number;
        sampleRate: number;
        format: AudioFormat;
    }>;
    abstract listVoices(language?: LanguageCode): Promise<TTSSpeakerProfile[]>;
    abstract getVoice(voiceId: string): Promise<TTSSpeakerProfile | null>;
    abstract estimateDuration(text: string, language: LanguageCode, options?: TTSSynthesizeOptions): Promise<number>;
    abstract checkHealth(): Promise<{
        healthy: boolean;
        latencyMs?: number;
        message?: string;
    }>;
    abstract estimateCost(characters: number, language: LanguageCode, voiceId?: string): Promise<number>;
}
export declare function adjustTTSDuration(originalDuration: number, targetDuration: number, maxStretchRatio?: number, maxShrinkRatio?: number): {
    adjustedDuration: number;
    stretchRatio: number;
    overflow: boolean;
};
export declare class StubTTSProvider extends TTSProvider {
    readonly providerId = "stub-tts";
    readonly providerName = "Stub TTS Provider";
    readonly config: TTSProviderConfig;
    private charDurationMap;
    synthesize(taskId: string, segments: TTSSynthesizeSegment[], options?: TTSSynthesizeOptions): Promise<TTSBatchResult>;
    synthesizeSingle(taskId: string, text: string, language: LanguageCode, options?: TTSSynthesizeOptions): Promise<{
        audioUrl: string;
        durationMs: number;
        sampleRate: number;
        format: AudioFormat;
    }>;
    listVoices(language?: LanguageCode): Promise<TTSSpeakerProfile[]>;
    getVoice(voiceId: string): Promise<TTSSpeakerProfile | null>;
    estimateDuration(text: string, language: LanguageCode, options?: TTSSynthesizeOptions): Promise<number>;
    checkHealth(): Promise<{
        healthy: boolean;
        latencyMs?: number;
        message?: string;
    }>;
    estimateCost(characters: number, _language: LanguageCode, _voiceId?: string): Promise<number>;
    private estimateTextDuration;
    private getDefaultVoice;
}
