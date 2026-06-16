import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import type {
  TTSProvider,
  LipSyncProvider,
  TimelineAligner,
  TTSSynthesizeOptions,
  TTSSynthesizeSegment,
  TTSAudioSegment,
  LipSyncSegmentInput,
  LipSyncOptions,
  LipSyncQuality,
  LanguageCode,
  FullTimeline,
  DubbingTrack,
  LipSyncResult,
  TTSSpeakerProfile,
} from '@videoloc/common';
import { adjustTTSDuration } from '@videoloc/common';
import { DubbingRepository } from '../repository/dubbing-repo';

const SynthesizeSchema = z.object({
  taskId: z.string(),
  segments: z.array(
    z.object({
      segmentId: z.string(),
      text: z.string(),
      language: z.string(),
      startTimeMs: z.number(),
      endTimeMs: z.number(),
      translationResultId: z.string().optional(),
      speakerId: z.string().optional(),
    })
  ),
  options: z.object({
    voiceMapping: z.record(z.string(), z.record(z.string(), z.string())).optional(),
    speed: z.number().optional(),
    pitch: z.number().optional(),
    emotion: z.string().optional(),
    sampleRate: z.number().optional(),
    outputFormat: z.string().optional(),
    maxStretchRatio: z.number().optional(),
  }).optional(),
});

const LipSyncSchema = z.object({
  taskId: z.string(),
  videoUrl: z.string(),
  audioUrl: z.string().optional(),
  language: z.string(),
  segments: z.array(
    z.object({
      segmentId: z.string(),
      videoClipUrl: z.string().optional(),
      audioClipUrl: z.string(),
      startTimeMs: z.number(),
      endTimeMs: z.number(),
      speakerId: z.string().optional(),
    })
  ),
  options: z.object({
    quality: z.enum(['fast', 'balanced', 'high']).optional(),
    resolution: z.object({ width: z.number(), height: z.number() }).optional(),
    fps: z.number().optional(),
    outputFormat: z.string().optional(),
  }).optional(),
});

const AlignTimelineSchema = z.object({
  taskId: z.string(),
  language: z.string(),
  timeline: z.any(),
});

const VoiceMappingSchema = z.object({
  taskId: z.string(),
  voiceMapping: z.record(z.string(), z.record(z.string(), z.string())),
});

export function createDubbingRoutes(
  ttsProvider: TTSProvider,
  lipSyncProvider: LipSyncProvider,
  timelineAligner: TimelineAligner,
  repository: DubbingRepository
): Router {
  const router = Router();

  router.get('/voices', async (req: Request, res: Response) => {
    const lang = req.query.lang as LanguageCode | undefined;
    const voices = await ttsProvider.listVoices(lang);
    res.json({ voices, count: voices.length });
  });

  router.get('/voices/:voiceId', async (req: Request, res: Response) => {
    const voice = await ttsProvider.getVoice(req.params.voiceId);
    if (!voice) return res.status(404).json({ error: 'Voice not found' });
    res.json({ voice });
  });

  router.post('/voice-mapping', (req: Request, res: Response) => {
    const parseResult = VoiceMappingSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }
    const { taskId, voiceMapping } = parseResult.data;
    repository.setVoiceMapping(taskId, voiceMapping as any);
    res.json({ taskId, voiceMapping });
  });

  router.get('/voice-mapping/:taskId', (req: Request, res: Response) => {
    const mapping = repository.getVoiceMapping(req.params.taskId);
    res.json({ taskId: req.params.taskId, voiceMapping: mapping ?? {} });
  });

  router.post('/tts/synthesize', async (req: Request, res: Response) => {
    try {
      const parseResult = SynthesizeSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ error: parseResult.error.errors });
      }

      const { taskId, segments, options } = parseResult.data;
      const voiceMapping = options?.voiceMapping as Record<string, Partial<Record<LanguageCode, string>>> | undefined;

      const ttsSegments: TTSSynthesizeSegment[] = [];
      const perLanguageOptions: Map<string, TTSSynthesizeOptions> = new Map();

      for (const seg of segments) {
        const lang = seg.language as LanguageCode;
        ttsSegments.push({
          ...seg,
          language: lang,
        });

        const opts: TTSSynthesizeOptions = {
          speed: options?.speed,
          pitch: options?.pitch,
          emotion: options?.emotion,
          sampleRate: options?.sampleRate,
          outputFormat: options?.outputFormat as any,
          targetDurationMs: seg.endTimeMs - seg.startTimeMs,
          maxStretchRatio: options?.maxStretchRatio,
        };

        if (voiceMapping && seg.speakerId) {
          opts.voiceId = voiceMapping[seg.speakerId]?.[lang];
        }
        opts.speakerId = seg.speakerId;

        perLanguageOptions.set(seg.segmentId, opts);
      }

      const results: TTSAudioSegment[] = [];
      const languages = new Set(segments.map(s => s.language));

      for (const lang of languages) {
        const langSegments = ttsSegments.filter(s => s.language === lang);
        const firstSeg = langSegments[0];
        const opts = perLanguageOptions.get(firstSeg.segmentId) ?? {};

        const batchResult = await ttsProvider.synthesize(taskId, langSegments, opts);
        results.push(...batchResult.segments);
      }

      repository.saveTTS(taskId, results);

      const byLanguage: Record<string, TTSAudioSegment[]> = {};
      for (const r of results) {
        if (!byLanguage[r.language]) byLanguage[r.language] = [];
        byLanguage[r.language].push(r);
      }

      const overflowCount = results.filter(r => {
        const adj = adjustTTSDuration(r.originalDurationMs, r.targetDurationMs);
        return adj.overflow;
      }).length;

      res.json({
        taskId,
        segments: results,
        count: results.length,
        byLanguage: Object.fromEntries(
          Object.entries(byLanguage).map(([lang, segs]) => [
            lang,
            {
              count: segs.length,
              totalDuration: segs.reduce((s, r) => s + r.targetDurationMs, 0),
              avgStretch: segs.reduce((s, r) => s + r.stretchRatio, 0) / segs.length,
            },
          ])
        ),
        overflowCount,
        totalDurationMs: results.reduce((s, r) => s + r.targetDurationMs, 0),
      });
    } catch (err) {
      console.error('[tts] synthesize error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.post('/tts/single', async (req: Request, res: Response) => {
    try {
      const { taskId, text, language, options } = req.body as {
        taskId: string;
        text: string;
        language: LanguageCode;
        options?: TTSSynthesizeOptions;
      };
      const result = await ttsProvider.synthesizeSingle(taskId, text, language, options);
      const estimated = await ttsProvider.estimateDuration(text, language, options);
      res.json({ audio: result, estimatedDuration: estimated });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.get('/tts/:taskId', (req: Request, res: Response) => {
    const { taskId } = req.params;
    const { lang } = req.query;
    const all = repository.getTTS(taskId);
    if (!all) return res.status(404).json({ error: 'TTS segments not found' });
    const filtered = lang ? all.filter(s => s.language === lang) : all;

    const byLang: Record<string, TTSAudioSegment[]> = {};
    for (const s of filtered) {
      if (!byLang[s.language]) byLang[s.language] = [];
      byLang[s.language].push(s);
    }

    res.json({ taskId, segments: filtered, byLanguage: byLang, count: filtered.length });
  });

  router.post('/timeline/align', async (req: Request, res: Response) => {
    try {
      const parseResult = AlignTimelineSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ error: parseResult.error.errors });
      }

      const { taskId, language, timeline } = parseResult.data;
      const tl = timeline as FullTimeline;
      const lang = language as LanguageCode;

      const result = timelineAligner.alignTimeline(tl, lang);
      const validation = timelineAligner.validateAlignment(
        { ...tl, segments: result.alignedSegments },
        lang
      );

      const updatedTTSSegments: TTSAudioSegment[] = [];
      for (const seg of result.alignedSegments) {
        const tts = seg.tts[lang];
        if (tts) updatedTTSSegments.push(tts);
      }
      if (updatedTTSSegments.length > 0) {
        repository.saveTTS(taskId, updatedTTSSegments);
      }

      res.json({
        taskId,
        language: lang,
        alignedSegments: result.alignedSegments,
        alignmentResults: result.alignmentResults,
        stats: result.stats,
        validation,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.post('/lipsync/sync', async (req: Request, res: Response) => {
    try {
      const parseResult = LipSyncSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ error: parseResult.error.errors });
      }

      const { taskId, videoUrl, audioUrl, language, segments, options } = parseResult.data;
      const lang = language as LanguageCode;

      const ttsSegments = repository.getTTS(taskId);

      const inputs: LipSyncSegmentInput[] = segments.map(s => ({
        ...s,
        language: lang,
        videoClipUrl: s.videoClipUrl ?? videoUrl,
        audioClipUrl: s.audioClipUrl ?? (ttsSegments?.find(t => t.segmentId === s.segmentId && t.language === lang)?.audioUrl),
      }));

      const result = await lipSyncProvider.sync(
        taskId,
        videoUrl,
        audioUrl ?? `stub://tts/${taskId}/composite_${lang}.mp3`,
        inputs,
        options as LipSyncOptions
      );

      repository.saveLipSync(taskId, lang, result.results);

      const lowQualitySegments = result.results.filter(r => r.qualityScore < 0.7).length;

      const lipSyncTrack: LipSyncResult = {
        id: `lipsync_${taskId}_${lang}_${uuidv4().slice(0, 6)}`,
        taskId,
        language: lang,
        videoUrl: result.compositeVideoUrl ?? '',
        qualityScore: result.overallQualityScore,
        details: {
          lipSyncConfidence: result.overallQualityScore,
        },
        warningMessages: result.warnings,
        createdAt: new Date(),
      };

      res.json({
        taskId,
        language: lang,
        segments: result.results,
        compositeVideoUrl: result.compositeVideoUrl,
        overallQualityScore: result.overallQualityScore,
        lowQualityCount: lowQualitySegments,
        warnings: result.warnings,
        track: lipSyncTrack,
      });
    } catch (err) {
      console.error('[lipsync] sync error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.post('/lipsync/evaluate', async (req: Request, res: Response) => {
    try {
      const { taskId, syncedVideoUrl, originalVideoUrl } = req.body as {
        taskId: string;
        syncedVideoUrl: string;
        originalVideoUrl?: string;
      };
      const report = await lipSyncProvider.evaluateQuality(taskId, syncedVideoUrl, originalVideoUrl);
      res.json({ taskId, qualityReport: report });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.get('/lipsync/:taskId', (req: Request, res: Response) => {
    const { taskId } = req.params;
    const { lang } = req.query;
    const results = repository.getLipSync(
      taskId,
      lang ? (lang as LanguageCode) : undefined
    );
    if (!results) return res.status(404).json({ error: 'Lip sync results not found' });
    res.json({ taskId, results });
  });

  router.post('/tracks/compose', (req: Request, res: Response) => {
    const { taskId, language, speakerProfiles } = req.body as {
      taskId: string;
      language: LanguageCode;
      speakerProfiles: Record<string, TTSSpeakerProfile>;
    };

    const ttsSegs = repository.getTTSByLanguage(taskId, language);
    if (ttsSegs.length === 0) {
      return res.status(404).json({ error: `No TTS segments for task ${taskId} and language ${language}` });
    }

    const totalDuration = ttsSegs.reduce((s, t) => s + t.targetDurationMs, 0);

    const track: DubbingTrack = {
      id: `track_${taskId}_${language}_${uuidv4().slice(0, 6)}`,
      taskId,
      language,
      speakerProfiles,
      audioUrl: `stub://storage/${taskId}/tracks/${language}/composite.mp3`,
      format: 'mp3',
      sampleRate: 22050,
      channels: 1,
      durationMs: totalDuration,
      segments: ttsSegs.map(t => ({
        segmentId: t.segmentId,
        startTimeMs: t.startTimeMs,
        endTimeMs: t.endTimeMs,
        audioUrl: t.audioUrl,
        language,
        speakerId: t.speakerId,
      })),
      createdAt: new Date(),
    };

    repository.saveTrack(track);
    res.json({ track, segmentCount: ttsSegs.length, totalDurationMs: totalDuration });
  });

  router.get('/tracks/:taskId', (req: Request, res: Response) => {
    const { taskId } = req.params;
    const { lang } = req.query;
    const tracks = repository.getTracks(taskId);
    if (!tracks) return res.status(404).json({ error: 'Tracks not found' });
    const filtered = lang ? tracks.filter(t => t.language === lang) : tracks;
    res.json({ taskId, tracks: filtered, count: filtered.length });
  });

  return router;
}
