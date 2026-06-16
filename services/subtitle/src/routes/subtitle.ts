import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import type {
  SubtitleTrack,
  SubtitleEntry,
  SubtitleStyle,
  SubtitleFormat,
  LanguageCode,
  TranslationResult,
  TimelineSegment,
} from '@videoloc/common';
import {
  generateSRT,
  generateVTT,
  generateASS,
  parseSRT,
  parseVTT,
  defaultSubtitleStyle,
} from './subtitle-formats';
import { SubtitleRepository } from '../repository/subtitle-repo';

const GenerateFromTranslationsSchema = z.object({
  taskId: z.string(),
  translations: z.array(
    z.object({
      segmentId: z.string(),
      sourceText: z.string(),
      targetText: z.string(),
      sourceLang: z.string(),
      targetLang: z.string(),
      startTimeMs: z.number(),
      endTimeMs: z.number(),
    })
  ),
  format: z.enum(['srt', 'vtt', 'ass']),
  styleId: z.string().optional(),
});

const GenerateFromTimelineSchema = z.object({
  taskId: z.string(),
  timeline: z.any(),
  targetLanguages: z.array(z.string()),
  formats: z.array(z.enum(['srt', 'vtt', 'ass'])),
  styleId: z.string().optional(),
  generateFrom: z.enum(['asr', 'translation']).default('translation'),
});

const StyleSchema = z.object({
  fontFamily: z.string().default('Arial'),
  fontSize: z.number().default(24),
  primaryColor: z.string().default('&H00FFFFFF'),
  outlineColor: z.string().default('&H00000000'),
  backColor: z.string().default('&H80000000'),
  bold: z.boolean().default(true),
  italic: z.boolean().default(false),
  alignment: z.number().default(2),
  outline: z.number().default(2),
  shadow: z.number().default(1),
  marginV: z.number().default(20),
  marginH: z.number().default(20),
});

const BurnSchema = z.object({
  taskId: z.string(),
  videoUrl: z.string(),
  subtitleUrl: z.string(),
  language: z.string(),
  format: z.enum(['srt', 'vtt', 'ass']),
  styleId: z.string().optional(),
  outputFormat: z.string().optional(),
});

export function createSubtitleRoutes(repository: SubtitleRepository): Router {
  const router = Router();

  router.post('/styles', (req: Request, res: Response) => {
    const parseResult = StyleSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }
    const id = `style_${uuidv4().slice(0, 8)}`;
    const style = repository.saveStyle(id, { ...parseResult.data });
    res.status(201).json({ id, style });
  });

  router.get('/styles', (_req: Request, res: Response) => {
    res.json({ styles: repository.listStyles() });
  });

  router.get('/styles/default', (_req: Request, res: Response) => {
    res.json({ id: 'default', style: defaultSubtitleStyle });
  });

  router.get('/styles/:id', (req: Request, res: Response) => {
    const s = repository.getStyle(req.params.id);
    if (!s) return res.status(404).json({ error: 'Style not found' });
    res.json({ id: req.params.id, style: s });
  });

  router.post('/generate/from-translations', (req: Request, res: Response) => {
    const parseResult = GenerateFromTranslationsSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }

    const { taskId, translations, format, styleId } = parseResult.data;
    const fmt = format as SubtitleFormat;

    const byLanguage = new Map<LanguageCode, SubtitleEntry[]>();
    for (const tr of translations) {
      const lang = tr.targetLang as LanguageCode;
      if (!byLanguage.has(lang)) byLanguage.set(lang, []);
      byLanguage.get(lang)!.push({
        id: `sub_${tr.segmentId}`,
        index: byLanguage.get(lang)!.length,
        startTimeMs: tr.startTimeMs,
        endTimeMs: tr.endTimeMs,
        text: tr.targetText,
        language: lang,
        styleId,
      });
    }

    const tracks: SubtitleTrack[] = [];
    for (const [lang, entries] of byLanguage) {
      entries.sort((a, b) => a.startTimeMs - b.startTimeMs);
      entries.forEach((e, i) => (e.index = i));

      const content = this_generateSubtitle(entries, fmt);
      const contentUrl = `stub://storage/${taskId}/subtitles/${lang}_${Date.now()}.${fmt}`;

      const track: SubtitleTrack = {
        id: `track_${taskId}_${lang}_${fmt}_${uuidv4().slice(0, 6)}`,
        taskId,
        language: lang,
        format: fmt,
        contentUrl,
        style: styleId ? repository.getStyle(styleId) : undefined,
        entries,
        createdAt: new Date(),
      };
      tracks.push(repository.saveTrack(track));
    }

    res.json({
      taskId,
      tracks,
      formats: [fmt],
      languages: Array.from(byLanguage.keys()),
    });
  });

  router.post('/generate/from-timeline', (req: Request, res: Response) => {
    const parseResult = GenerateFromTimelineSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }

    const { taskId, timeline, targetLanguages, formats, styleId, generateFrom } = parseResult.data;
    const segs = timeline.segments as TimelineSegment[];
    const tracks: SubtitleTrack[] = [];

    for (const lang of targetLanguages) {
      const language = lang as LanguageCode;
      const entries: SubtitleEntry[] = [];

      for (const seg of segs) {
        let text = '';
        if (generateFrom === 'asr') {
          text = seg.asr?.text ?? '';
        } else {
          text = seg.translations[language]?.selectedTranslation ?? seg.asr?.text ?? '';
        }
        if (!text) continue;

        entries.push({
          id: `sub_${seg.id}_${lang}`,
          index: entries.length,
          startTimeMs: seg.source.startTimeMs,
          endTimeMs: seg.source.endTimeMs,
          text,
          language,
          styleId,
        });
      }

      entries.sort((a, b) => a.startTimeMs - b.startTimeMs);
      entries.forEach((e, i) => (e.index = i));

      for (const fmt of formats) {
        const format = fmt as SubtitleFormat;
        const content = this_generateSubtitle(entries, format);
        const contentUrl = `stub://storage/${taskId}/subtitles/${lang}_${format}_${Date.now()}.${format}`;

        const track: SubtitleTrack = {
          id: `track_${taskId}_${lang}_${format}_${uuidv4().slice(0, 6)}`,
          taskId,
          language,
          format,
          contentUrl,
          style: styleId ? repository.getStyle(styleId) : undefined,
          entries,
          createdAt: new Date(),
        };
        tracks.push(repository.saveTrack(track));
      }
    }

    res.json({
      taskId,
      tracks,
      formats,
      languages: targetLanguages,
      totalEntries: tracks.reduce((s, t) => s + t.entries.length, 0),
    });
  });

  router.get('/tracks/:taskId', (req: Request, res: Response) => {
    const { taskId } = req.params;
    const { lang, format } = req.query;
    const all = repository.getTracks(taskId);
    if (!all) return res.status(404).json({ error: 'Subtitle tracks not found' });

    let filtered = all;
    if (lang) filtered = filtered.filter(t => t.language === lang);
    if (format) filtered = filtered.filter(t => t.format === format);

    const byLang: Record<string, SubtitleTrack[]> = {};
    for (const t of filtered) {
      if (!byLang[t.language]) byLang[t.language] = [];
      byLang[t.language].push(t);
    }

    res.json({ taskId, tracks: filtered, byLanguage: byLang, count: filtered.length });
  });

  router.get('/tracks/:taskId/export', (req: Request, res: Response) => {
    const { taskId } = req.params;
    const { lang, format } = req.query;
    if (!lang || !format) {
      return res.status(400).json({ error: 'lang and format query params required' });
    }

    const track = repository.getTrack(taskId, lang as LanguageCode, format as SubtitleFormat);
    if (!track) return res.status(404).json({ error: 'Track not found' });

    const content = this_generateSubtitle(track.entries, track.format);

    res.setHeader('Content-Type', this_getContentType(track.format));
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="subtitles_${taskId}_${lang}.${track.format}"`
    );
    res.send(content);
  });

  router.post('/tracks/:taskId/convert', (req: Request, res: Response) => {
    const { taskId } = req.params;
    const { lang, fromFormat, toFormat } = req.body as {
      lang: LanguageCode;
      fromFormat: SubtitleFormat;
      toFormat: SubtitleFormat;
    };

    const fromTrack = repository.getTrack(taskId, lang, fromFormat);
    if (!fromTrack) return res.status(404).json({ error: 'Source track not found' });

    const content = this_generateSubtitle(fromTrack.entries, toFormat);
    const contentUrl = `stub://storage/${taskId}/subtitles/${lang}_${toFormat}_${Date.now()}.${toFormat}`;

    const newTrack: SubtitleTrack = {
      id: `track_${taskId}_${lang}_${toFormat}_${uuidv4().slice(0, 6)}`,
      taskId,
      language: lang,
      format: toFormat,
      contentUrl,
      style: fromTrack.style,
      entries: fromTrack.entries,
      createdAt: new Date(),
    };
    repository.saveTrack(newTrack);

    res.json({
      taskId,
      fromFormat,
      toFormat,
      track: newTrack,
    });
  });

  router.post('/parse', (req: Request, res: Response) => {
    const { content, format } = req.body as { content: string; format: SubtitleFormat };
    let entries: SubtitleEntry[] = [];
    try {
      if (format === 'srt') entries = parseSRT(content);
      else if (format === 'vtt') entries = parseVTT(content);
      else return res.status(400).json({ error: `Parsing for ${format} not implemented` });

      res.json({
        entries,
        count: entries.length,
        duration:
          entries.length > 0
            ? entries[entries.length - 1].endTimeMs - entries[0].startTimeMs
            : 0,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Parse error' });
    }
  });

  router.post('/burn', (req: Request, res: Response) => {
    const parseResult = BurnSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }
    const { taskId, videoUrl, language, format, styleId, outputFormat } = parseResult.data;

    const burnedUrl = `stub://storage/${taskId}/burned/${language}_${uuidv4().slice(0, 6)}.${outputFormat ?? 'mp4'}`;
    repository.setBurnedVideo(taskId, language as LanguageCode, burnedUrl);

    const track = repository.getTrack(taskId, language as LanguageCode, format);

    res.json({
      taskId,
      language,
      burnedVideoUrl: burnedUrl,
      originalVideoUrl: videoUrl,
      subtitleTrack: track,
      style: styleId ? repository.getStyle(styleId) : undefined,
    });
  });

  router.get('/burned/:taskId/:language', (req: Request, res: Response) => {
    const url = repository.getBurnedVideo(req.params.taskId, req.params.language as LanguageCode);
    if (!url) return res.status(404).json({ error: 'Burned video not found' });
    res.json({ burnedVideoUrl: url });
  });

  return router;
}

function this_generateSubtitle(entries: SubtitleEntry[], format: SubtitleFormat): string {
  switch (format) {
    case 'srt': return generateSRT(entries);
    case 'vtt': return generateVTT(entries);
    case 'ass': return generateASS(entries);
  }
}

function this_getContentType(format: SubtitleFormat): string {
  switch (format) {
    case 'srt': return 'application/x-subrip';
    case 'vtt': return 'text/vtt';
    case 'ass': return 'text/x-ass';
  }
}
