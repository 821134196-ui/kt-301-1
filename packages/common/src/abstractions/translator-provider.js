"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.StubTranslatorProvider = exports.TranslatorProvider = void 0;
exports.applyGlossaryToText = applyGlossaryToText;
exports.extractUntranslatableTerms = extractUntranslatableTerms;
class TranslatorProvider {
}
exports.TranslatorProvider = TranslatorProvider;
function applyGlossaryToText(text, sourceLang, targetLang, glossaries) {
    let result = text;
    for (const glossary of glossaries) {
        if (glossary.sourceLang !== sourceLang)
            continue;
        if (!glossary.targetLangs.includes(targetLang))
            continue;
        for (const term of glossary.terms) {
            if (term.doNotTranslate) {
                const pattern = term.caseSensitive
                    ? new RegExp(`\\b${escapeRegex(term.source)}\\b`, 'g')
                    : new RegExp(`\\b${escapeRegex(term.source)}\\b`, 'gi');
                result = result.replace(pattern, `<span class="notranslate">${term.source}</span>`);
            }
            else {
                const pattern = term.caseSensitive
                    ? new RegExp(`\\b${escapeRegex(term.source)}\\b`, 'g')
                    : new RegExp(`\\b${escapeRegex(term.source)}\\b`, 'gi');
                result = result.replace(pattern, term.target);
            }
        }
    }
    return result;
}
function extractUntranslatableTerms(text, glossaries) {
    const result = [];
    for (const glossary of glossaries) {
        for (const term of glossary.terms) {
            if (!term.doNotTranslate)
                continue;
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
function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
class StubTranslatorProvider extends TranslatorProvider {
    providerId = 'stub-translator';
    providerName = 'Stub Translator Provider';
    config = {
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
    mockTranslations = {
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
    fallbackTranslate(text, sourceLang, targetLang) {
        return `[${targetLang}] ${text}`;
    }
    async translate(taskId, segments, options) {
        const startTime = Date.now();
        const translations = [];
        const metrics = [];
        let totalCharacters = 0;
        for (const seg of segments) {
            const callStart = Date.now();
            let sourceText = seg.sourceText;
            if (options?.glossaries) {
                sourceText = applyGlossaryToText(sourceText, seg.sourceLang, seg.targetLang, options.glossaries);
            }
            let translated = this.mockTranslations[seg.sourceLang]?.[seg.targetLang] ?? this.fallbackTranslate(seg.sourceText, seg.sourceLang, seg.targetLang);
            const alternatives = [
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
    async translateText(_taskId, text, sourceLang, targetLang, options) {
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
    async getSupportedPairs() {
        return this.config.supportedLanguagePairs;
    }
    async supportsLanguagePair(source, target) {
        return this.config.supportedLanguagePairs.some(p => p.source === source && p.target === target);
    }
    async checkHealth() {
        return { healthy: true, latencyMs: 10 };
    }
    async estimateCost(characters, _sourceLang, _targetLang) {
        return characters / 1000000 * 20;
    }
}
exports.StubTranslatorProvider = StubTranslatorProvider;
//# sourceMappingURL=translator-provider.js.map