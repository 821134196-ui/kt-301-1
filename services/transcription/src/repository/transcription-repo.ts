import type {
  Glossary,
  TermEntry,
  LanguageCode,
  ASRResult,
  TranslationResult,
} from '@videoloc/common';

export class TranscriptionRepository {
  asrResults: Map<string, ASRResult[]> = new Map();
  translations: Map<string, TranslationResult[]> = new Map();
  glossaries: Map<string, Glossary> = new Map();
  terms: Map<string, TermEntry> = new Map();

  saveASR(taskId: string, results: ASRResult[]): ASRResult[] {
    this.asrResults.set(taskId, results);
    return results;
  }
  getASR(taskId: string): ASRResult[] | undefined {
    return this.asrResults.get(taskId);
  }
  saveTranslations(taskId: string, results: TranslationResult[]): TranslationResult[] {
    const existing = this.translations.get(taskId) ?? [];
    const byKey = new Map(existing.map(t => [`${t.segmentId}_${t.targetLang}`, t]));
    for (const t of results) {
      byKey.set(`${t.segmentId}_${t.targetLang}`, t);
    }
    this.translations.set(taskId, Array.from(byKey.values()));
    return this.translations.get(taskId)!;
  }
  getTranslations(taskId: string): TranslationResult[] | undefined {
    return this.translations.get(taskId);
  }
  getTranslationsByLanguage(taskId: string, lang: LanguageCode): TranslationResult[] {
    return (this.translations.get(taskId) ?? []).filter(t => t.targetLang === lang);
  }

  saveGlossary(g: Glossary): Glossary {
    this.glossaries.set(g.id, g);
    for (const t of g.terms) {
      this.terms.set(t.id, t);
    }
    return g;
  }
  getGlossary(id: string): Glossary | undefined {
    return this.glossaries.get(id);
  }
  listGlossaries(tenantId: string): Glossary[] {
    return Array.from(this.glossaries.values()).filter(g => g.tenantId === tenantId);
  }
  getGlossariesByIds(ids: string[]): Glossary[] {
    return ids.map(id => this.glossaries.get(id)).filter((g): g is Glossary => g !== undefined);
  }
  deleteGlossary(id: string): boolean {
    const g = this.glossaries.get(id);
    if (g) {
      for (const t of g.terms) {
        this.terms.delete(t.id);
      }
    }
    return this.glossaries.delete(id);
  }
}
