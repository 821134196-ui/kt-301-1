import { Router } from 'express';
import type { ASRProvider, TranslatorProvider, Glossary, TermEntry, LanguageCode, TranslationResult, ASRResult } from '@videoloc/common';
export declare class TranscriptionRepository {
    asrResults: Map<string, ASRResult[]>;
    translations: Map<string, TranslationResult[]>;
    glossaries: Map<string, Glossary>;
    terms: Map<string, TermEntry>;
    saveASR(taskId: string, results: ASRResult[]): ASRResult[];
    getASR(taskId: string): ASRResult[] | undefined;
    saveTranslations(taskId: string, results: TranslationResult[]): TranslationResult[];
    getTranslations(taskId: string): TranslationResult[] | undefined;
    getTranslationsByLanguage(taskId: string, lang: LanguageCode): TranslationResult[];
    saveGlossary(g: Glossary): Glossary;
    getGlossary(id: string): Glossary | undefined;
    listGlossaries(tenantId: string): Glossary[];
    getGlossariesByIds(ids: string[]): Glossary[];
    deleteGlossary(id: string): boolean;
}
export declare function createTranscriptionRoutes(asrProvider: ASRProvider, translatorProvider: TranslatorProvider, repository: TranscriptionRepository): Router;
