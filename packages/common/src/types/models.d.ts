export interface ModelProviderConfig {
    providerId: string;
    providerName: string;
    type: 'asr' | 'translator' | 'tts' | 'lip-sync' | 'media';
    enabled: boolean;
    priority: number;
    rateLimit?: {
        requestsPerMinute: number;
        requestsPerHour: number;
    };
    retryPolicy?: {
        maxRetries: number;
        backoffMs: number;
        backoffMultiplier: number;
    };
    credentials?: Record<string, string>;
    settings?: Record<string, unknown>;
}
export interface ASRProviderConfig extends ModelProviderConfig {
    type: 'asr';
    supportedLanguages: string[];
    wordTimestampSupport: boolean;
    speakerDiarizationSupport: boolean;
}
export interface TranslatorProviderConfig extends ModelProviderConfig {
    type: 'translator';
    supportedLanguagePairs: Array<{
        source: string;
        target: string;
    }>;
    glossarySupport: boolean;
    formalitySupport: boolean;
}
export interface TTSProviderConfig extends ModelProviderConfig {
    type: 'tts';
    supportedLanguages: string[];
    supportedVoices: Array<{
        voiceId: string;
        name: string;
        language: string;
        gender: 'male' | 'female' | 'neutral';
        styles?: string[];
    }>;
    emotionSupport: boolean;
    speedControl: {
        min: number;
        max: number;
        step: number;
    };
    pitchControl: {
        min: number;
        max: number;
        step: number;
    };
    sampleRates: number[];
}
export interface LipSyncProviderConfig extends ModelProviderConfig {
    type: 'lip-sync';
    supportedFormats: string[];
    supportedResolutions: Array<{
        width: number;
        height: number;
    }>;
    qualityPresets: Array<{
        id: string;
        name: string;
        description: string;
    }>;
}
export interface MediaProcessorConfig extends ModelProviderConfig {
    type: 'media';
    supportedInputFormats: string[];
    supportedOutputFormats: string[];
    hardwareAcceleration: boolean;
}
export interface ModelCallMetrics {
    providerId: string;
    taskId: string;
    startTime: Date;
    endTime: Date;
    durationMs: number;
    tokens?: {
        input: number;
        output: number;
    };
    characters?: number;
    secondsOfAudio?: number;
    success: boolean;
    error?: string;
    retryCount: number;
    cost?: number;
}
