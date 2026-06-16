"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TranscriptionRepository = void 0;
exports.createTranscriptionRoutes = createTranscriptionRoutes;
const express_1 = require("express");
const zod_1 = require("zod");
const uuid_1 = require("uuid");
const common_1 = require("@videoloc/common");
class TranscriptionRepository {
    asrResults = new Map();
    translations = new Map();
    glossaries = new Map();
    terms = new Map();
    saveASR(taskId, results) {
        this.asrResults.set(taskId, results);
        return results;
    }
    getASR(taskId) {
        return this.asrResults.get(taskId);
    }
    saveTranslations(taskId, results) {
        const existing = this.translations.get(taskId) ?? [];
        const byKey = new Map(existing.map(t => [`${t.segmentId}_${t.targetLang}`, t]));
        for (const t of results) {
            byKey.set(`${t.segmentId}_${t.targetLang}`, t);
        }
        this.translations.set(taskId, Array.from(byKey.values()));
        return this.translations.get(taskId);
    }
    getTranslations(taskId) {
        return this.translations.get(taskId);
    }
    getTranslationsByLanguage(taskId, lang) {
        return (this.translations.get(taskId) ?? []).filter(t => t.targetLang === lang);
    }
    saveGlossary(g) {
        this.glossaries.set(g.id, g);
        for (const t of g.terms) {
            this.terms.set(t.id, t);
        }
        return g;
    }
    getGlossary(id) {
        return this.glossaries.get(id);
    }
    listGlossaries(tenantId) {
        return Array.from(this.glossaries.values()).filter(g => g.tenantId === tenantId);
    }
    getGlossariesByIds(ids) {
        return ids.map(id => this.glossaries.get(id)).filter((g) => g !== undefined);
    }
    deleteGlossary(id) {
        const g = this.glossaries.get(id);
        if (g) {
            for (const t of g.terms) {
                this.terms.delete(t.id);
            }
        }
        return this.glossaries.delete(id);
    }
}
exports.TranscriptionRepository = TranscriptionRepository;
const TranscribeSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    audioUrl: zod_1.z.string(),
    segmentTimestamps: zod_1.z.array(zod_1.z.object({
        segmentId: zod_1.z.string(),
        startTimeMs: zod_1.z.number(),
        endTimeMs: zod_1.z.number(),
    })),
    options: zod_1.z.object({
        language: zod_1.z.string().optional(),
        speakerDiarization: zod_1.z.boolean().optional(),
        wordTimestamps: zod_1.z.boolean().optional(),
    }).optional(),
});
const TranslateSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    segments: zod_1.z.array(zod_1.z.object({
        segmentId: zod_1.z.string(),
        sourceText: zod_1.z.string(),
        sourceLang: zod_1.z.string(),
        targetLang: zod_1.z.string(),
        startTimeMs: zod_1.z.number(),
        endTimeMs: zod_1.z.number(),
        asrResultId: zod_1.z.string().optional(),
    })),
    options: zod_1.z.object({
        formality: zod_1.z.enum(['formal', 'informal', 'default']).optional(),
        glossaryIds: zod_1.z.array(zod_1.z.string()).optional(),
        domain: zod_1.z.string().optional(),
        alternatives: zod_1.z.number().optional(),
    }).optional(),
});
const ReviewSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    reviewedBy: zod_1.z.string(),
    reviews: zod_1.z.array(zod_1.z.object({
        translationId: zod_1.z.string().optional(),
        segmentId: zod_1.z.string(),
        targetLang: zod_1.z.string(),
        selectedTranslation: zod_1.z.string().optional(),
        customTranslation: zod_1.z.string().optional(),
        reviewed: zod_1.z.boolean(),
        comments: zod_1.z.string().optional(),
    })),
});
const GlossarySchema = zod_1.z.object({
    tenantId: zod_1.z.string(),
    name: zod_1.z.string(),
    sourceLang: zod_1.z.string(),
    targetLangs: zod_1.z.array(zod_1.z.string()),
});
const TermSchema = zod_1.z.object({
    tenantId: zod_1.z.string(),
    source: zod_1.z.string(),
    target: zod_1.z.string(),
    sourceLang: zod_1.z.string(),
    targetLang: zod_1.z.string(),
    caseSensitive: zod_1.z.boolean().default(false),
    doNotTranslate: zod_1.z.boolean().default(false),
    domain: zod_1.z.string().optional(),
});
function createTranscriptionRoutes(asrProvider, translatorProvider, repository) {
    const router = (0, express_1.Router)();
    router.post('/asr/transcribe', async (req, res) => {
        try {
            const parseResult = TranscribeSchema.safeParse(req.body);
            if (!parseResult.success) {
                return res.status(400).json({ error: parseResult.error.errors });
            }
            const { taskId, audioUrl, segmentTimestamps, options } = parseResult.data;
            const result = await asrProvider.transcribe(taskId, audioUrl, segmentTimestamps, options);
            repository.saveASR(taskId, result.results);
            res.json({
                results: result.results,
                detectedLanguage: result.detectedLanguage,
                speakers: result.speakers,
                wordCount: result.words.length,
            });
        }
        catch (err) {
            console.error('[asr] transcribe error:', err);
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.get('/asr/:taskId', (req, res) => {
        const results = repository.getASR(req.params.taskId);
        if (!results) {
            return res.status(404).json({ error: 'ASR results not found' });
        }
        res.json({
            taskId: req.params.taskId,
            results,
            totalSegments: results.length,
            avgConfidence: results.reduce((s, r) => s + r.confidence, 0) / results.length,
        });
    });
    router.post('/translate/batch', async (req, res) => {
        try {
            const parseResult = TranslateSchema.safeParse(req.body);
            if (!parseResult.success) {
                return res.status(400).json({ error: parseResult.error.errors });
            }
            const { taskId, segments, options } = parseResult.data;
            const glossaries = options?.glossaryIds
                ? repository.getGlossariesByIds(options.glossaryIds)
                : [];
            const translateSegments = segments.map(s => ({
                ...s,
                sourceLang: s.sourceLang,
                targetLang: s.targetLang,
            }));
            const translateOptions = {
                formality: options?.formality,
                glossaries,
                domain: options?.domain,
                alternatives: options?.alternatives ?? 2,
            };
            const result = await translatorProvider.translate(taskId, translateSegments, translateOptions);
            for (const t of result.translations) {
                const matchedAsr = (repository.getASR(taskId) ?? []).find(a => a.segmentId === t.segmentId);
                if (matchedAsr) {
                    t.asrResultId = matchedAsr.id;
                }
            }
            repository.saveTranslations(taskId, result.translations);
            const glossaryApplied = result.translations.filter(t => t.translations.some(tr => tr.provenance === 'glossary')).length;
            res.json({
                taskId,
                translations: result.translations,
                count: result.translations.length,
                targetLanguages: Array.from(new Set(result.translations.map(t => t.targetLang))),
                glossaryAppliedCount: glossaryApplied,
                untranslated: result.untranslated,
            });
        }
        catch (err) {
            console.error('[translate] batch error:', err);
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.post('/translate/text', async (req, res) => {
        try {
            const { taskId, text, sourceLang, targetLang, options } = req.body;
            const glossaries = options?.glossaryIds
                ? repository.getGlossariesByIds(options.glossaryIds)
                : undefined;
            const result = await translatorProvider.translateText(taskId, text, sourceLang, targetLang, { ...options, glossaries });
            const dntTerms = glossaries ? (0, common_1.extractUntranslatableTerms)(text, glossaries) : [];
            res.json({
                translation: result.text,
                alternatives: result.alternatives,
                doNotTranslateTerms: dntTerms.map(t => ({ source: t.source, target: t.target })),
            });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.get('/translate/:taskId', (req, res) => {
        const { taskId } = req.params;
        const { lang } = req.query;
        const all = repository.getTranslations(taskId);
        if (!all) {
            return res.status(404).json({ error: 'Translations not found' });
        }
        const filtered = lang
            ? all.filter(t => t.targetLang === lang)
            : all;
        const byLanguage = {};
        for (const t of filtered) {
            if (!byLanguage[t.targetLang])
                byLanguage[t.targetLang] = [];
            byLanguage[t.targetLang].push(t);
        }
        res.json({ taskId, translations: filtered, byLanguage, total: filtered.length });
    });
    router.post('/review/submit', async (req, res) => {
        try {
            const parseResult = ReviewSchema.safeParse(req.body);
            if (!parseResult.success) {
                return res.status(400).json({ error: parseResult.error.errors });
            }
            const { taskId, reviewedBy, reviews } = parseResult.data;
            const existing = repository.getTranslations(taskId) ?? [];
            const updated = [];
            for (const review of reviews) {
                const match = existing.find(t => t.segmentId === review.segmentId && t.targetLang === review.targetLang);
                if (!match)
                    continue;
                if (review.customTranslation) {
                    const alt = {
                        text: review.customTranslation,
                        provenance: 'human',
                        score: 1.0,
                    };
                    match.translations.unshift(alt);
                    match.selectedTranslation = review.customTranslation;
                }
                else if (review.selectedTranslation) {
                    match.selectedTranslation = review.selectedTranslation;
                }
                match.reviewed = review.reviewed;
                match.reviewedBy = reviewedBy;
                match.reviewedAt = new Date();
                if (review.comments) {
                    match.comments = review.comments;
                }
                updated.push(match);
            }
            repository.saveTranslations(taskId, updated);
            const pendingCount = existing.filter(t => !t.reviewed).length;
            res.json({
                taskId,
                reviewedCount: updated.length,
                pendingCount,
                totalCount: existing.length,
                reviewedBy,
            });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.get('/review/:taskId/summary', (req, res) => {
        const all = repository.getTranslations(req.params.taskId);
        if (!all) {
            return res.status(404).json({ error: 'Translations not found' });
        }
        const reviewed = all.filter(t => t.reviewed).length;
        const byLang = {};
        for (const t of all) {
            if (!byLang[t.targetLang]) {
                byLang[t.targetLang] = { total: 0, reviewed: 0, pending: 0 };
            }
            byLang[t.targetLang].total++;
            if (t.reviewed)
                byLang[t.targetLang].reviewed++;
            else
                byLang[t.targetLang].pending++;
        }
        res.json({
            taskId: req.params.taskId,
            total: all.length,
            reviewed,
            pending: all.length - reviewed,
            progress: Math.round((reviewed / all.length) * 100),
            byLanguage: byLang,
        });
    });
    router.post('/glossaries', (req, res) => {
        const parseResult = GlossarySchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const { tenantId, name, sourceLang, targetLangs } = parseResult.data;
        const glossary = {
            id: `glossary_${(0, uuid_1.v4)().slice(0, 8)}`,
            tenantId,
            name,
            sourceLang: sourceLang,
            targetLangs: targetLangs,
            terms: [],
            createdAt: new Date(),
        };
        repository.saveGlossary(glossary);
        res.status(201).json({ glossary });
    });
    router.get('/glossaries/:tenantId', (req, res) => {
        const list = repository.listGlossaries(req.params.tenantId);
        res.json({ glossaries: list, count: list.length });
    });
    router.get('/glossaries/:id', (req, res) => {
        const g = repository.getGlossary(req.params.id);
        if (!g)
            return res.status(404).json({ error: 'Glossary not found' });
        res.json({ glossary: g });
    });
    router.post('/glossaries/:glossaryId/terms', (req, res) => {
        const parseResult = TermSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const g = repository.getGlossary(req.params.glossaryId);
        if (!g)
            return res.status(404).json({ error: 'Glossary not found' });
        const term = {
            id: `term_${(0, uuid_1.v4)().slice(0, 8)}`,
            ...parseResult.data,
            sourceLang: parseResult.data.sourceLang,
            targetLang: parseResult.data.targetLang,
            createdAt: new Date(),
        };
        g.terms.push(term);
        repository.saveGlossary(g);
        res.status(201).json({ term, glossary: g });
    });
    router.delete('/glossaries/:glossaryId/terms/:termId', (req, res) => {
        const g = repository.getGlossary(req.params.glossaryId);
        if (!g)
            return res.status(404).json({ error: 'Glossary not found' });
        const before = g.terms.length;
        g.terms = g.terms.filter(t => t.id !== req.params.termId);
        repository.saveGlossary(g);
        res.json({ removed: before - g.terms.length });
    });
    router.delete('/glossaries/:id', (req, res) => {
        const ok = repository.deleteGlossary(req.params.id);
        res.json({ success: ok });
    });
    router.get('/providers/asr/languages', async (_req, res) => {
        const langs = await asrProvider.getSupportedLanguages();
        res.json({ languages: langs });
    });
    router.get('/providers/translator/pairs', async (_req, res) => {
        const pairs = await translatorProvider.getSupportedPairs();
        res.json({ pairs, count: pairs.length });
    });
    return router;
}
//# sourceMappingURL=transcription.js.map