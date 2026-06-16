import type { TranslationResult, TranslationAlternative } from '../types/timeline';
import type { LanguageCode, TermEntry, Glossary } from '../types/domain';
import type { TranslatorProviderConfig, ModelCallMetrics } from '../types/models';
export interface TranslateOptions {
    formality?: 'formal' | 'informal' | 'default';
    glossaries?: Glossary[];
    domain?: string;
    preserveFormatting?: boolean;
    htmlEnabled?: boolean;
    extraContext?: string;
    batchSize?: number;
    alternatives?: number;
}
export interface TranslateSegment {
    segmentId: string;
    sourceText: string;
    sourceLang: LanguageCode;
    targetLang: LanguageCode;
    startTimeMs: number;
    endTimeMs: number;
}
export interface TranslateBatchResult {
    translations: TranslationResult[];
    metrics: ModelCallMetrics[];
    untranslated?: Array<{
        segmentId: string;
        reason: string;
    }>;
}
export declare abstract class TranslatorProvider {
    abstract readonly providerId: string;
    abstract readonly providerName: string;
    abstract readonly config: TranslatorProviderConfig;
    abstract translate(taskId: string, segments: TranslateSegment[], options?: TranslateOptions): Promise<TranslateBatchResult>;
    abstract translateText(taskId: string, text: string, sourceLang: LanguageCode, targetLang: LanguageCode, options?: TranslateOptions): Promise<{
        text: string;
        alternatives?: TranslationAlternative[];
    }>;
    abstract getSupportedPairs(): Promise<Array<{
        source: LanguageCode;
        target: LanguageCode;
    }>>;
    abstract supportsLanguagePair(source: LanguageCode, target: LanguageCode): Promise<boolean>;
    abstract checkHealth(): Promise<{
        healthy: boolean;
        latencyMs?: number;
        message?: string;
    }>;
    abstract estimateCost(characters: number, sourceLang: LanguageCode, targetLang: LanguageCode): Promise<number>;
}
export declare function applyGlossaryToText(text: string, sourceLang: LanguageCode, targetLang: LanguageCode, glossaries: Glossary[]): string;
export declare function extractUntranslatableTerms(text: string, glossaries: Glossary[]): TermEntry[];
export declare class StubTranslatorProvider extends TranslatorProvider {
    readonly providerId = "stub-translator";
    readonly providerName = "Stub Translator Provider";
    readonly config: TranslatorProviderConfig;
    private mockTranslations;
    private fallbackTranslate;
    translate(taskId: string, segments: TranslateSegment[], options?: TranslateOptions): Promise<TranslateBatchResult>;
    translateText(_taskId: string, text: string, sourceLang: LanguageCode, targetLang: LanguageCode, options?: TranslateOptions): Promise<{
        text: string;
        alternatives?: TranslationAlternative[];
    }>;
    getSupportedPairs(): Promise<Array<{
        source: LanguageCode;
        target: LanguageCode;
    }>>;
    supportsLanguagePair(source: LanguageCode, target: LanguageCode): Promise<boolean>;
    checkHealth(): Promise<{
        healthy: boolean;
        latencyMs?: number;
        message?: string;
    }>;
    estimateCost(characters: number, _sourceLang: LanguageCode, _targetLang: LanguageCode): Promise<number>;
}
