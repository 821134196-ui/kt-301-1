import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import type { LanguageCode } from '@videoloc/common';
import type {
  ReviewStage,
  SegmentReview,
  ReviewSession,
  ReworkRequest,
} from '../repository/review-repo';
import type { ReviewRepository } from '../repository/review-repo';

const CreateReviewSchema = z.object({
  taskId: z.string(),
  segmentId: z.string(),
  stage: z.enum(['asr', 'translation', 'tts', 'lip_sync', 'final']),
  language: z.string().optional(),
  reviewedBy: z.string(),
  status: z.enum(['approved', 'rejected', 'adjusted']),
  comments: z.string().optional(),
  asr: z.object({
    originalText: z.string(),
    correctedText: z.string().optional(),
    confidence: z.number(),
    timingAdjustment: z.object({ startTimeMs: z.number().optional(), endTimeMs: z.number().optional() }).optional(),
  }).optional(),
  translation: z.object({
    originalText: z.string(),
    sourceLang: z.string(),
    targetLang: z.string(),
    correctedText: z.string().optional(),
    alternatives: z.array(z.string()).optional(),
  }).optional(),
  tts: z.object({
    voiceId: z.string().optional(),
    originalSpeed: z.number(),
    adjustedSpeed: z.number().optional(),
    originalPitch: z.number(),
    adjustedPitch: z.number().optional(),
    emotion: z.string().optional(),
    reSynthesizeRequired: z.boolean(),
  }).optional(),
  lipSync: z.object({
    originalQuality: z.number(),
    requiresRedo: z.boolean(),
  }).optional(),
});

const CreateSessionSchema = z.object({
  taskId: z.string(),
  stage: z.enum(['asr', 'translation', 'tts', 'lip_sync', 'final']),
  reviewerId: z.string(),
  totalSegments: z.number(),
});

const CreateReworkSchema = z.object({
  taskId: z.string(),
  requestedBy: z.string(),
  stages: z.array(z.enum(['asr', 'translation', 'tts', 'lip_sync', 'final'])),
  segmentIds: z.array(z.string()),
  language: z.string().optional(),
  reason: z.string(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
});

export function createReviewRoutes(repository: ReviewRepository): Router {
  const router = Router();

  router.post('/sessions', (req: Request, res: Response) => {
    const parseResult = CreateSessionSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }
    const { taskId, stage, reviewerId, totalSegments } = parseResult.data;

    const existingActive = repository.getActiveSession(taskId);
    if (existingActive) {
      existingActive.status = 'abandoned';
      repository.saveSession(existingActive);
    }

    const session: ReviewSession = {
      id: `session_${uuidv4().slice(0, 8)}`,
      taskId,
      stage,
      reviewerId,
      startedAt: new Date(),
      lastActivityAt: new Date(),
      status: 'in_progress',
      reviewedSegmentIds: [],
      totalSegments,
      progressPercent: 0,
    };
    repository.saveSession(session);
    res.status(201).json({ session });
  });

  router.get('/sessions/:taskId', (req: Request, res: Response) => {
    const sessions = repository.getSessions(req.params.taskId);
    const active = repository.getActiveSession(req.params.taskId);
    res.json({ sessions, active, count: sessions.length });
  });

  router.post('/sessions/:taskId/complete', (req: Request, res: Response) => {
    const active = repository.getActiveSession(req.params.taskId);
    if (!active) return res.status(404).json({ error: 'No active session' });
    active.status = 'completed';
    active.completedAt = new Date();
    active.progressPercent = 100;
    repository.saveSession(active);
    res.json({ session: active, reviewedCount: active.reviewedSegmentIds.length });
  });

  router.post('/reviews', (req: Request, res: Response) => {
    const parseResult = CreateReviewSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }

    const review: SegmentReview = {
      id: `review_${uuidv4().slice(0, 8)}`,
      ...(parseResult.data as any),
      language: parseResult.data.language as any,
      reviewedAt: new Date(),
      flags: {
        requiresReProcessing: parseResult.data.status === 'rejected' || parseResult.data.status === 'adjusted',
        reprocessStages: parseResult.data.status === 'rejected' ? [parseResult.data.stage] : [],
      },
    } as SegmentReview;
    repository.saveReview(review);

    const active = repository.getActiveSession(review.taskId);
    if (active && active.stage === review.stage) {
      if (!active.reviewedSegmentIds.includes(review.segmentId)) {
        active.reviewedSegmentIds.push(review.segmentId);
      }
      active.progressPercent = Math.round((active.reviewedSegmentIds.length / Math.max(1, active.totalSegments)) * 100);
      active.lastActivityAt = new Date();
      repository.saveSession(active);
    }

    res.status(201).json({
      review,
      sessionProgress: active?.progressPercent,
    });
  });

  router.get('/reviews/:taskId', (req: Request, res: Response) => {
    const { taskId } = req.params;
    const { stage, segmentId, status } = req.query;
    let reviews = repository.getReviewsByTask(taskId);

    if (stage) reviews = reviews.filter(r => r.stage === stage);
    if (segmentId) reviews = reviews.filter(r => r.segmentId === segmentId);
    if (status) reviews = reviews.filter(r => r.status === status);

    const summary = {
      total: reviews.length,
      byStatus: reviews.reduce((acc, r) => {
        acc[r.status] = (acc[r.status] ?? 0) + 1;
        return acc;
      }, {} as Record<string, number>),
      byStage: reviews.reduce((acc, r) => {
        if (!acc[r.stage]) acc[r.stage] = { approved: 0, rejected: 0, adjusted: 0, total: 0 };
        acc[r.stage][r.status]++;
        acc[r.stage].total++;
        return acc;
      }, {} as Record<string, Record<string, number>>),
    };

    res.json({ reviews, summary, count: reviews.length });
  });

  router.get('/reviews/:taskId/summary', (req: Request, res: Response) => {
    const all = repository.getReviewsByTask(req.params.taskId);
    const segmentsWithIssues = new Set(all
      .filter(r => r.status !== 'approved')
      .map(r => r.segmentId));

    const byLanguage: Record<string, Record<string, number>> = {};
    for (const r of all) {
      if (!r.language) continue;
      if (!byLanguage[r.language]) byLanguage[r.language] = { total: 0, issues: 0 };
      byLanguage[r.language].total++;
      if (r.status !== 'approved') byLanguage[r.language].issues++;
    }

    res.json({
      taskId: req.params.taskId,
      totalReviews: all.length,
      approved: all.filter(r => r.status === 'approved').length,
      adjusted: all.filter(r => r.status === 'adjusted').length,
      rejected: all.filter(r => r.status === 'rejected').length,
      segmentsWithIssues: segmentsWithIssues.size,
      segmentsReviewed: new Set(all.map(r => r.segmentId)).size,
      byLanguage,
    });
  });

  router.post('/segments/:taskId/:segmentId/play', (req: Request, res: Response) => {
    const { taskId, segmentId } = req.params;
    const { language, type = 'tts', range } = req.body as {
      language?: string;
      type?: 'original' | 'tts' | 'synced';
      range?: { startMs?: number; endMs?: number };
    };

    res.json({
      taskId,
      segmentId,
      type,
      language,
      audioUrl: `stub://playback/${taskId}/${segmentId}/${type}_${language ?? 'source'}.mp3`,
      videoUrl: type === 'synced' ? `stub://playback/${taskId}/${segmentId}/synced_${language}.mp4` : undefined,
      range,
      waveform: Array.from({ length: 50 }, () => Math.random() * 0.8 + 0.1),
    });
  });

  router.post('/segments/:taskId/:segmentId/audio-preview', async (req: Request, res: Response) => {
    const { taskId, segmentId } = req.params;
    const { text, language, voiceId, speed, pitch, emotion } = req.body as {
      text: string;
      language: string;
      voiceId?: string;
      speed?: number;
      pitch?: number;
      emotion?: string;
    };

    res.json({
      taskId,
      segmentId,
      text,
      language,
      previewAudioUrl: `stub://preview/${taskId}/${segmentId}/${Date.now()}.mp3`,
      estimatedDuration: Math.round(text.length * (language.startsWith('zh') ? 180 : 80) / (speed ?? 1)),
      parameters: { voiceId, speed, pitch, emotion },
    });
  });

  router.post('/reworks', (req: Request, res: Response) => {
    const parseResult = CreateReworkSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }

    const rework: ReworkRequest = {
      id: `rework_${uuidv4().slice(0, 8)}`,
      ...(parseResult.data as any),
      language: parseResult.data.language as any,
      createdAt: new Date(),
      status: 'pending',
    } as ReworkRequest;
    repository.saveRework(rework);
    res.status(201).json({ rework });
  });

  router.get('/reworks/:taskId', (req: Request, res: Response) => {
    const reworks = repository.getReworks(req.params.taskId);
    const summary = {
      total: reworks.length,
      byStatus: reworks.reduce((acc, r) => {
        acc[r.status] = (acc[r.status] ?? 0) + 1;
        return acc;
      }, {} as Record<string, number>),
      byPriority: reworks.reduce((acc, r) => {
        acc[r.priority] = (acc[r.priority] ?? 0) + 1;
        return acc;
      }, {} as Record<string, number>),
      pendingSegments: new Set(reworks.filter(r => r.status !== 'completed').flatMap(r => r.segmentIds)).size,
    };
    res.json({ reworks, summary, count: reworks.length });
  });

  router.post('/reworks/:taskId/:reworkId/complete', (req: Request, res: Response) => {
    const { taskId, reworkId } = req.params;
    const { assignedWorker, notes } = req.body as { assignedWorker?: string; notes?: string };
    const result = repository.updateRework(taskId, reworkId, {
      status: 'completed',
      assignedWorker,
      completedAt: new Date(),
    });
    if (!result) return res.status(404).json({ error: 'Rework not found' });
    res.json({ rework: result, notes });
  });

  router.get('/timeline/:taskId/review-ready', (req: Request, res: Response) => {
    const { taskId } = req.params;
    const reviews = repository.getReviewsByTask(taskId);
    const reworks = repository.getReworks(taskId);

    const pendingReworks = reworks.filter(r => r.status !== 'completed').length;
    const rejectedSegments = new Set(reviews.filter(r => r.status === 'rejected').map(r => r.segmentId));
    const readyForFinal = pendingReworks === 0 && rejectedSegments.size === 0;

    res.json({
      taskId,
      readyForFinal,
      pendingReworks,
      rejectedSegmentsCount: rejectedSegments.size,
      totalReviews: reviews.length,
      approvedRatio: reviews.length > 0
        ? reviews.filter(r => r.status === 'approved').length / reviews.length
        : 0,
      flags: {
        asrIssues: reviews.some(r => r.stage === 'asr' && r.status !== 'approved'),
        translationIssues: reviews.some(r => r.stage === 'translation' && r.status !== 'approved'),
        ttsIssues: reviews.some(r => r.stage === 'tts' && r.status !== 'approved'),
        lipSyncIssues: reviews.some(r => r.stage === 'lip_sync' && r.status !== 'approved'),
      },
    });
  });

  router.post('/segments/:taskId/batch-review', (req: Request, res: Response) => {
    const { taskId, reviewedBy, decisions, stage } = req.body as {
      taskId: string;
      reviewedBy: string;
      decisions: Array<{
        segmentId: string;
        status: 'approved' | 'rejected' | 'adjusted';
        language?: string;
        comments?: string;
        correctedText?: string;
      }>;
      stage: ReviewStage;
    };

    const created: SegmentReview[] = [];
    for (const d of decisions) {
      const review: SegmentReview = {
        id: `review_${uuidv4().slice(0, 6)}`,
        taskId,
        segmentId: d.segmentId,
        stage,
        language: d.language as any,
        reviewedBy,
        reviewedAt: new Date(),
        status: d.status,
        comments: d.comments,
        flags: {
          requiresReProcessing: d.status !== 'approved',
          reprocessStages: d.status === 'rejected' ? [stage] : [],
        },
      };
      created.push(repository.saveReview(review));
    }

    res.json({
      taskId,
      stage,
      reviewedCount: created.length,
      approved: created.filter(r => r.status === 'approved').length,
      adjusted: created.filter(r => r.status === 'adjusted').length,
      rejected: created.filter(r => r.status === 'rejected').length,
    });
  });

  return router;
}
