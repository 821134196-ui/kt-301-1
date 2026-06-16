import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import type {
  ASRProvider,
  TranslatorProvider,
  ASRTranscribeOptions,
  TranslateOptions,
  TranslateSegment,
  Glossary,
  TermEntry,
  LanguageCode,
  TranslationResult,
  ASRResult,
  TranslationAlternative,
} from '@videoloc/common';
import { applyGlossaryToText, extractUntranslatableTerms } from '@videoloc/common';
import { TranscriptionRepository } from '../repository/transcription-repo';

const TranscribeSchema = z.object({
  taskId: z.string(),
  audioUrl: z.string(),
  segmentTimestamps: z.array(
    z.object({
      segmentId: z.string(),
      startTimeMs: z.number(),
      endTimeMs: z.number(),
    })
  ),
  options: z.object({
    language: z.string().optional(),
    speakerDiarization: z.boolean().optional(),
    wordTimestamps: z.boolean().optional(),
  }).optional(),
});

const TranslateSchema = z.object({
  taskId: z.string(),
  segments: z.array(
    z.object({
      segmentId: z.string(),
      sourceText: z.string(),
      sourceLang: z.string(),
      targetLang: z.string(),
      startTimeMs: z.number(),
      endTimeMs: z.number(),
      asrResultId: z.string().optional(),
    })
  ),
  options: z.object({
    formality: z.enum(['formal', 'informal', 'default']).optional(),
    glossaryIds: z.array(z.string()).optional(),
    domain: z.string().optional(),
    alternatives: z.number().optional(),
  }).optional(),
});

const ReviewSchema = z.object({
  taskId: z.string(),
  reviewedBy: z.string(),
  reviews: z.array(
    z.object({
      translationId: z.string().optional(),
      segmentId: z.string(),
      targetLang: z.string(),
      selectedTranslation: z.string().optional(),
      customTranslation: z.string().optional(),
      reviewed: z.boolean(),
      comments: z.string().optional(),
    })
  ),
});

const GlossarySchema = z.object({
  tenantId: z.string(),
  name: z.string(),
  sourceLang: z.string(),
  targetLangs: z.array(z.string()),
});

const TermSchema = z.object({
  tenantId: z.string(),
  source: z.string(),
  target: z.string(),
  sourceLang: z.string(),
  targetLang: z.string(),
  caseSensitive: z.boolean().default(false),
  doNotTranslate: z.boolean().default(false),
  domain: z.string().optional(),
});

export function createTranscriptionRoutes(
  asrProvider: ASRProvider,
  translatorProvider: TranslatorProvider,
  repository: TranscriptionRepository
): Router {
  const router = Router();

  router.post('/asr/transcribe', async (req: Request, res: Response) => {
    try {
      const parseResult = TranscribeSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ error: parseResult.error.errors });
      }
      const { taskId, audioUrl, segmentTimestamps, options } = parseResult.data;

      const result = await asrProvider.transcribe(
        taskId,
        audioUrl,
        segmentTimestamps,
        options as ASRTranscribeOptions
      );

      repository.saveASR(taskId, result.results);

      res.json({
        results: result.results,
        detectedLanguage: result.detectedLanguage,
        speakers: result.speakers,
        wordCount: result.words.length,
      });
    } catch (err) {
      console.error('[asr] transcribe error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.get('/asr/:taskId', (req: Request, res: Response) => {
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

  router.post('/translate/batch', async (req: Request, res: Response) => {
    try {
      const parseResult = TranslateSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ error: parseResult.error.errors });
      }

      const { taskId, segments, options } = parseResult.data;
      const glossaries = options?.glossaryIds
        ? repository.getGlossariesByIds(options.glossaryIds)
        : [];

      const translateSegments: TranslateSegment[] = segments.map(s => ({
        ...s,
        sourceLang: s.sourceLang as LanguageCode,
        targetLang: s.targetLang as LanguageCode,
      }));

      const translateOptions: TranslateOptions = {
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

      const glossaryApplied = result.translations.filter(t =>
        t.translations.some(tr => tr.provenance === 'glossary')
      ).length;

      res.json({
        taskId,
        translations: result.translations,
        count: result.translations.length,
        targetLanguages: Array.from(new Set(result.translations.map(t => t.targetLang))),
        glossaryAppliedCount: glossaryApplied,
        untranslated: result.untranslated,
      });
    } catch (err) {
      console.error('[translate] batch error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.post('/translate/text', async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        taskId: string;
        text: string;
        sourceLang: LanguageCode;
        targetLang: LanguageCode;
        options?: TranslateOptions & { glossaryIds?: string[] };
      };
      const { taskId, text, sourceLang, targetLang, options } = body;

      const glossaries = options?.glossaryIds
        ? repository.getGlossariesByIds(options.glossaryIds)
        : options?.glossaries;

      const result = await translatorProvider.translateText(
        taskId,
        text,
        sourceLang,
        targetLang,
        { ...options, glossaries }
      );

      const dntTerms = glossaries ? extractUntranslatableTerms(text, glossaries) : [];

      res.json({
        translation: result.text,
        alternatives: result.alternatives,
        doNotTranslateTerms: dntTerms.map(t => ({ source: t.source, target: t.target })),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.get('/translate/:taskId', (req: Request, res: Response) => {
    const { taskId } = req.params;
    const { lang } = req.query;
    const all = repository.getTranslations(taskId);
    if (!all) {
      return res.status(404).json({ error: 'Translations not found' });
    }

    const filtered = lang
      ? all.filter(t => t.targetLang === lang)
      : all;

    const byLanguage: Record<string, TranslationResult[]> = {};
    for (const t of filtered) {
      if (!byLanguage[t.targetLang]) byLanguage[t.targetLang] = [];
      byLanguage[t.targetLang].push(t);
    }

    res.json({ taskId, translations: filtered, byLanguage, total: filtered.length });
  });

  router.post('/review/submit', async (req: Request, res: Response) => {
    try {
      const parseResult = ReviewSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ error: parseResult.error.errors });
      }

      const { taskId, reviewedBy, reviews } = parseResult.data;
      const existing = repository.getTranslations(taskId) ?? [];
      const updated: TranslationResult[] = [];

      for (const review of reviews) {
        const match = existing.find(t =>
          t.segmentId === review.segmentId && t.targetLang === review.targetLang
        );
        if (!match) continue;

        if (review.customTranslation) {
          const alt: TranslationAlternative = {
            text: review.customTranslation,
            provenance: 'human',
            score: 1.0,
          };
          match.translations.unshift(alt);
          match.selectedTranslation = review.customTranslation;
        } else if (review.selectedTranslation) {
          match.selectedTranslation = review.selectedTranslation;
        }

        match.reviewed = review.reviewed;
        match.reviewedBy = reviewedBy;
        match.reviewedAt = new Date();

        if (review.comments) {
          (match as any).comments = review.comments;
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
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.get('/review/:taskId/summary', (req: Request, res: Response) => {
    const all = repository.getTranslations(req.params.taskId);
    if (!all) {
      return res.status(404).json({ error: 'Translations not found' });
    }
    const reviewed = all.filter(t => t.reviewed).length;
    const byLang: Record<string, { total: number; reviewed: number; pending: number }> = {};
    for (const t of all) {
      if (!byLang[t.targetLang]) {
        byLang[t.targetLang] = { total: 0, reviewed: 0, pending: 0 };
      }
      byLang[t.targetLang].total++;
      if (t.reviewed) byLang[t.targetLang].reviewed++;
      else byLang[t.targetLang].pending++;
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

  router.post('/glossaries', (req: Request, res: Response) => {
    const parseResult = GlossarySchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }
    const { tenantId, name, sourceLang, targetLangs } = parseResult.data;
    const glossary: Glossary = {
      id: `glossary_${uuidv4().slice(0, 8)}`,
      tenantId,
      name,
      sourceLang: sourceLang as LanguageCode,
      targetLangs: targetLangs as LanguageCode[],
      terms: [],
      createdAt: new Date(),
    };
    repository.saveGlossary(glossary);
    res.status(201).json({ glossary });
  });

  router.get('/glossaries/:tenantId', (req: Request, res: Response) => {
    const list = repository.listGlossaries(req.params.tenantId);
    res.json({ glossaries: list, count: list.length });
  });

  router.get('/glossaries/:id', (req: Request, res: Response) => {
    const g = repository.getGlossary(req.params.id);
    if (!g) return res.status(404).json({ error: 'Glossary not found' });
    res.json({ glossary: g });
  });

  router.post('/glossaries/:glossaryId/terms', (req: Request, res: Response) => {
    const parseResult = TermSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }
    const g = repository.getGlossary(req.params.glossaryId);
    if (!g) return res.status(404).json({ error: 'Glossary not found' });

    const term: TermEntry = {
      id: `term_${uuidv4().slice(0, 8)}`,
      ...parseResult.data,
      sourceLang: parseResult.data.sourceLang as LanguageCode,
      targetLang: parseResult.data.targetLang as LanguageCode,
      createdAt: new Date(),
    };
    g.terms.push(term);
    repository.saveGlossary(g);
    res.status(201).json({ term, glossary: g });
  });

  router.delete('/glossaries/:glossaryId/terms/:termId', (req: Request, res: Response) => {
    const g = repository.getGlossary(req.params.glossaryId);
    if (!g) return res.status(404).json({ error: 'Glossary not found' });
    const before = g.terms.length;
    g.terms = g.terms.filter(t => t.id !== req.params.termId);
    repository.saveGlossary(g);
    res.json({ removed: before - g.terms.length });
  });

  router.delete('/glossaries/:id', (req: Request, res: Response) => {
    const ok = repository.deleteGlossary(req.params.id);
    res.json({ success: ok });
  });

  router.get('/providers/asr/languages', async (_req, res: Response) => {
    const langs = await asrProvider.getSupportedLanguages();
    res.json({ languages: langs });
  });

  router.get('/providers/translator/pairs', async (_req, res: Response) => {
    const pairs = await translatorProvider.getSupportedPairs();
    res.json({ pairs, count: pairs.length });
  });

  return router;
}
