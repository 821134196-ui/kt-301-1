import type { Glossary, TermEntry, LanguageCode, ASRResult, TranslationResult } from '@videoloc/common';
export interface ASRStoreEntry {
    segmentId: string;
    videoId: string;
    result: ASRResult;
    reviewed?: boolean;
    reviewedBy?: string;
}
export interface TranscriptionReview {
    id: string;
    segmentId: string;
    reviewerId: string;
    language: LanguageCode;
    originalText: string;
    correctedText?: string;
    status: 'pending' | 'approved' | 'rejected';
    comments?: string;
    createdAt: Date;
}
export declare class TranscriptionRepository {
    asrResults: Map<string, ASRStoreEntry>;
    translations: Map<string, TranslationResult[]>;
    glossaries: Map<string, Glossary>;
    terms: Map<string, TermEntry[]>;
    reviews: Map<string, TranscriptionReview[]>;
    saveASR(entry: ASRStoreEntry): ASRStoreEntry;
    getASR(segmentId: string): ASRStoreEntry | undefined;
    listASRByVideo(videoId: string): ASRStoreEntry[];
    saveTranslation(result: TranslationResult): TranslationResult;
    saveTranslationsBatch(results: TranslationResult[]): TranslationResult[];
    getTranslation(segmentId: string, targetLang: LanguageCode): TranslationResult | undefined;
    listTranslationsByLang(videoId: string, targetLang: LanguageCode): TranslationResult[];
    saveGlossary(g: Glossary): Glossary;
    getGlossary(id: string): Glossary | undefined;
    listGlossaries(tenantId: string): Glossary[];
    deleteGlossary(id: string): boolean;
    addTerm(glossaryId: string, term: TermEntry): TermEntry | null;
    removeTerm(glossaryId: string, termId: string): boolean;
    saveReview(r: TranscriptionReview): TranscriptionReview;
    getReviews(segmentId: string): TranscriptionReview[];
    getReviewProgress(videoId: string): {
        total: number;
        reviewed: number;
    };
}
