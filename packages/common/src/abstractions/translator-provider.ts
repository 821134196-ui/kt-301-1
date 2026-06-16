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
  untranslated?: Array<{ segmentId: string; reason: string }>;
}

export abstract class TranslatorProvider {
  abstract readonly providerId: string;
  abstract readonly providerName: string;
  abstract readonly config: TranslatorProviderConfig;

  abstract translate(
    taskId: string,
    segments: TranslateSegment[],
    options?: TranslateOptions
  ): Promise<TranslateBatchResult>;

  abstract translateText(
    taskId: string,
    text: string,
    sourceLang: LanguageCode,
    targetLang: LanguageCode,
    options?: TranslateOptions
  ): Promise<{ text: string; alternatives?: TranslationAlternative[] }>;

  abstract getSupportedPairs(): Promise<Array<{ source: LanguageCode; target: LanguageCode }>>;

  abstract supportsLanguagePair(source: LanguageCode, target: LanguageCode): Promise<boolean>;

  abstract checkHealth(): Promise<{ healthy: boolean; latencyMs?: number; message?: string }>;

  abstract estimateCost(characters: number, sourceLang: LanguageCode, targetLang: LanguageCode): Promise<number>;
}

export function applyGlossaryToText(
  text: string,
  sourceLang: LanguageCode,
  targetLang: LanguageCode,
  glossaries: Glossary[]
): string {
  let result = text;

  for (const glossary of glossaries) {
    if (glossary.sourceLang !== sourceLang) continue;
    if (!glossary.targetLangs.includes(targetLang)) continue;

    for (const term of glossary.terms) {
      if (term.doNotTranslate) {
        const pattern = term.caseSensitive
          ? new RegExp(`\\b${escapeRegex(term.source)}\\b`, 'g')
          : new RegExp(`\\b${escapeRegex(term.source)}\\b`, 'gi');
        result = result.replace(pattern, `<span class="notranslate">${term.source}</span>`);
      } else {
        const pattern = term.caseSensitive
          ? new RegExp(`\\b${escapeRegex(term.source)}\\b`, 'g')
          : new RegExp(`\\b${escapeRegex(term.source)}\\b`, 'gi');
        result = result.replace(pattern, term.target);
      }
    }
  }

  return result;
}

export function extractUntranslatableTerms(
  text: string,
  glossaries: Glossary[]
): TermEntry[] {
  const result: TermEntry[] = [];
  for (const glossary of glossaries) {
    for (const term of glossary.terms) {
      if (!term.doNotTranslate) continue;
      const pattern = term.caseSensitive
        ? new RegExp(`\\b${escapeRegex(term.source)}\\b`)
        : new RegExp(`\\b${escapeRegex(term.source)}\\b`, 'i');
      if (pattern.test(text)) {
        result.push(term);
      }
    }
  }
  return result;
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export class StubTranslatorProvider extends TranslatorProvider {
  readonly providerId = 'stub-translator';
  readonly providerName = 'Stub Translator Provider';
  readonly config: TranslatorProviderConfig = {
    providerId: 'stub-translator',
    providerName: 'Stub Translator',
    type: 'translator',
    enabled: true,
    priority: 100,
    supportedLanguagePairs: [
      { source: 'zh-CN', target: 'en-US' },
      { source: 'en-US', target: 'zh-CN' },
      { source: 'zh-CN', target: 'ja-JP' },
      { source: 'en-US', target: 'ja-JP' },
      { source: 'en-US', target: 'ko-KR' },
    ],
    glossarySupport: true,
    formalitySupport: true,
  };

  private mockTranslations: Record<string, Record<string, string>> = {
    'zh-CN': {
      'en-US': 'Welcome to our online learning platform.',
      'ja-JP': 'オンライン学習プラットフォームへようこそ。',
    },
    'en-US': {
      'zh-CN': '欢迎来到我们的在线学习平台。',
      'ja-JP': 'オンライン学習プラットフォームへようこそ。',
      'ko-KR': '온라인 학습 플랫폼에 오신 것을 환영합니다.',
    },
  };

  private fallbackTranslate(text: string, sourceLang: LanguageCode, targetLang: LanguageCode): string {
    return `[${targetLang}] ${text}`;
  }

  async translate(
    taskId: string,
    segments: TranslateSegment[],
    options?: TranslateOptions
  ): Promise<TranslateBatchResult> {
    const startTime = Date.now();
    const translations: TranslationResult[] = [];
    const metrics: ModelCallMetrics[] = [];
    let totalCharacters = 0;

    for (const seg of segments) {
      const callStart = Date.now();

      let sourceText = seg.sourceText;
      if (options?.glossaries) {
        sourceText = applyGlossaryToText(sourceText, seg.sourceLang, seg.targetLang, options.glossaries);
      }

      let translated = this.mockTranslations[seg.sourceLang]?.[seg.targetLang] ?? this.fallbackTranslate(seg.sourceText, seg.sourceLang, seg.targetLang);

      const alternatives: TranslationAlternative[] = [
        { text: translated, provenance: 'mt', score: 0.9 },
        { text: `${translated} (alt)`, provenance: 'mt', score: 0.75 },
      ];

      if (options?.glossaries) {
        const dnt = extractUntranslatableTerms(seg.sourceText, options.glossaries);
        if (dnt.length > 0) {
          alternatives.unshift({
            text: translated,
            provenance: 'glossary',
            score: 0.95,
          });
        }
      }

      const durationMs = seg.endTimeMs - seg.startTimeMs;
      totalCharacters += seg.sourceText.length;

      translations.push({
        id: `tr_${seg.segmentId}_${seg.targetLang}`,
        asrResultId: `asr_${seg.segmentId}`,
        segmentId: seg.segmentId,
        sourceText: seg.sourceText,
        sourceLang: seg.sourceLang,
        targetLang: seg.targetLang,
        translations: alternatives,
        selectedTranslation: alternatives[0].text,
        reviewed: false,
        startTimeMs: seg.startTimeMs,
        endTimeMs: seg.endTimeMs,
        provider: this.providerId,
      });

      metrics.push({
        providerId: this.providerId,
        taskId,
        startTime: new Date(callStart),
        endTime: new Date(Date.now() + 20),
        durationMs: 20,
        characters: seg.sourceText.length,
        success: true,
        retryCount: 0,
      });
    }

    const endTime = Date.now();
    metrics[0] = {
      ...metrics[0],
      startTime: new Date(startTime),
      endTime: new Date(endTime),
      durationMs: endTime - startTime,
      characters: totalCharacters,
    };

    return {
      translations,
      metrics,
    };
  }

  async translateText(
    _taskId: string,
    text: string,
    sourceLang: LanguageCode,
    targetLang: LanguageCode,
    options?: TranslateOptions
  ): Promise<{ text: string; alternatives?: TranslationAlternative[] }> {
    let processed = text;
    if (options?.glossaries) {
      processed = applyGlossaryToText(text, sourceLang, targetLang, options.glossaries);
    }

    const translated = this.mockTranslations[sourceLang]?.[targetLang] ?? this.fallbackTranslate(processed, sourceLang, targetLang);

    return {
      text: translated,
      alternatives: [
        { text: translated, provenance: 'mt', score: 0.9 },
      ],
    };
  }

  async getSupportedPairs(): Promise<Array<{ source: LanguageCode; target: LanguageCode }>> {
    return this.config.supportedLanguagePairs as Array<{ source: LanguageCode; target: LanguageCode }>;
  }

  async supportsLanguagePair(source: LanguageCode, target: LanguageCode): Promise<boolean> {
    return this.config.supportedLanguagePairs.some(
      p => p.source === source && p.target === target
    );
  }

  async checkHealth(): Promise<{ healthy: boolean; latencyMs?: number; message?: string }> {
    return { healthy: true, latencyMs: 10 };
  }

  async estimateCost(characters: number, _sourceLang: LanguageCode, _targetLang: LanguageCode): Promise<number> {
    return characters / 1000000 * 20;
  }
}
