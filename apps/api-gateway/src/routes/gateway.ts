import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';

export function createGatewayRoutes(services: Record<string, string>): Router {
  const router = Router();

  const CreatePipelineSchema = z.object({
    tenantId: z.string().default('default-tenant'),
    userId: z.string().default('default-user'),
    name: z.string(),
    file: z.object({
      name: z.string(),
      size: z.number(),
      data: z.string().optional(),
    }).optional(),
    sourceVideoId: z.string().optional(),
    sourceLanguage: z.string().default('en-US'),
    targetLanguages: z.array(z.string()),
    segmentStrategy: z.enum(['sentence', 'scene', 'auto']).default('sentence'),
    speakerSeparation: z.boolean().default(false),
    lipSyncQuality: z.enum(['fast', 'balanced', 'high']).default('balanced'),
    generateSubtitles: z.boolean().default(true),
    subtitleFormats: z.array(z.enum(['srt', 'vtt', 'ass'])).default(['srt', 'vtt']),
    burnSubtitles: z.boolean().default(false),
    glossaryIds: z.array(z.string()).default([]),
    requireHumanReview: z.boolean().default(false),
    reviewStages: z.array(z.enum(['asr', 'translation', 'tts', 'lip_sync', 'final'])).default([]),
    ttsVoiceMapping: z.record(z.string(), z.record(z.string(), z.string())).optional(),
    priority: z.number().default(5),
  });

  router.get('/services', (_req: Request, res: Response) => {
    res.json({ services, count: Object.keys(services).length });
  });

  router.get('/services/status', async (_req: Request, res: Response) => {
    const statuses: Record<string, { url: string; status: string }> = {};
    for (const [name, url] of Object.entries(services)) {
      statuses[name] = { url, status: 'configured' };
    }
    res.json({ statuses, gateway: 'ok' });
  });

  router.post('/pipeline/create', async (req: Request, res: Response) => {
    const parseResult = CreatePipelineSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }

    const params = parseResult.data;
    const taskId = `pipeline_${Date.now()}_${uuidv4().slice(0, 6)}`;

    const task = {
      id: taskId,
      name: params.name,
      tenantId: params.tenantId,
      userId: params.userId,
      config: {
        sourceLanguage: params.sourceLanguage,
        targetLanguages: params.targetLanguages,
        segmentStrategy: params.segmentStrategy,
        speakerSeparation: params.speakerSeparation,
        lipSyncQuality: params.lipSyncQuality,
        generateSubtitles: params.generateSubtitles,
        subtitleFormats: params.subtitleFormats,
        burnSubtitles: params.burnSubtitles,
        glossaryIds: params.glossaryIds,
        requireHumanReview: params.requireHumanReview,
        reviewStages: params.reviewStages,
        ttsVoiceMapping: params.ttsVoiceMapping,
        priority: params.priority,
      },
      sourceVideoId: params.sourceVideoId ?? `vid_${uuidv4().slice(0, 8)}`,
      stages: [
        'media_upload',
        'media_transcode',
        'audio_extract',
        'media_segment',
        params.speakerSeparation && 'speaker_diarization',
        'asr_transcribe',
        'glossary_preprocess',
        'machine_translate',
        params.requireHumanReview && 'human_review_translation',
        'tts_synthesize',
        'duration_align',
        'lip_sync',
        'lip_sync_quality_check',
        params.generateSubtitles && 'subtitle_generate',
        params.burnSubtitles && 'subtitle_burn',
        'final_composite',
        params.requireHumanReview && 'timeline_review',
        'billing_calculate',
      ].filter(Boolean),
      estimatedDurationMs: 90000,
      estimatedCost: {
        totalEstimatedAmount: 0,
        currency: 'USD',
      },
      createdAt: new Date(),
      orchestratorUrl: `${services.orchestrator}/api/v1/orchestrator/tasks`,
    };

    res.status(201).json({
      taskId,
      task,
      next: {
        action: 'start_pipeline',
        endpoint: `/api/v1/orchestrator/tasks/${taskId}/start`,
        method: 'POST',
      },
      endpoints: {
        upload: '/api/v1/media/upload',
        start: `/api/v1/orchestrator/tasks/${taskId}/start`,
        progress: `/api/v1/orchestrator/tasks/${taskId}/progress`,
        timeline: `/api/v1/orchestrator/tasks/${taskId}/timeline`,
        stream: `/api/v1/tasks/stream/${taskId}/events`,
      },
    });
  });

  router.get('/pipeline/:taskId/overview', (_req: Request, res: Response) => {
    const { taskId } = _req.params;
    res.json({
      taskId,
      overview: {
        media: { endpoint: `${services.media}/api/v1/media/videos/${taskId}` },
        transcription: { endpoint: `${services.transcription}/api/v1/transcription/asr/${taskId}` },
        translation: { endpoint: `${services.transcription}/api/v1/transcription/translate/${taskId}` },
        dubbing: { endpoint: `${services.dubbing}/api/v1/dubbing/tts/${taskId}` },
        lipsync: { endpoint: `${services.dubbing}/api/v1/dubbing/lipsync/${taskId}` },
        subtitle: { endpoint: `${services.subtitle}/api/v1/subtitle/tracks/${taskId}` },
        orchestrator: { endpoint: `${services.orchestrator}/api/v1/orchestrator/tasks/${taskId}` },
        review: { endpoint: `${services.review}/api/v1/review/reviews/${taskId}` },
        billing: { endpoint: `${services.billing}/api/v1/billing/usage/${taskId}` },
      },
    });
  });

  router.get('/languages', (_req: Request, res: Response) => {
    res.json({
      source: ['zh-CN', 'zh-TW', 'en-US', 'en-GB', 'ja-JP', 'ko-KR'],
      target: [
        'zh-CN', 'zh-TW', 'en-US', 'en-GB', 'ja-JP', 'ko-KR',
        'fr-FR', 'de-DE', 'es-ES', 'pt-BR', 'ru-RU', 'ar-SA',
        'hi-IN', 'th-TH', 'vi-VN', 'id-ID',
      ],
      commonPairs: [
        { source: 'zh-CN', target: 'en-US' },
        { source: 'en-US', target: 'zh-CN' },
        { source: 'zh-CN', target: 'ja-JP' },
        { source: 'en-US', target: 'ja-JP' },
        { source: 'en-US', target: 'ko-KR' },
        { source: 'en-US', target: 'es-ES' },
      ],
    });
  });

  router.get('/models/providers', (_req: Request, res: Response) => {
    res.json({
      asr: [
        { id: 'stub-asr', name: 'Stub ASR', type: 'stub', default: true },
      ],
      translator: [
        { id: 'stub-translator', name: 'Stub Translator', type: 'stub', default: true },
      ],
      tts: [
        { id: 'stub-tts', name: 'Stub TTS', type: 'stub', default: true },
      ],
      lipSync: [
        { id: 'stub-lipsync', name: 'Stub Wav2Lip', type: 'stub', default: true },
      ],
      media: [
        { id: 'stub-media', name: 'Stub FFmpeg', type: 'stub', default: true },
      ],
    });
  });

  router.get('/plans', (_req: Request, res: Response) => {
    res.json({
      plans: [
        {
          id: 'free',
          name: 'Free',
          price: 0,
          minutes: 60,
          concurrentTasks: 1,
          features: ['Standard ASR', 'Basic Translation', 'TTS', 'Subtitle Export'],
          queue: 'standard',
        },
        {
          id: 'basic',
          name: 'Basic',
          price: 49,
          minutes: 500,
          concurrentTasks: 3,
          features: ['All Free features', 'Lip Sync', 'Priority Queue', 'Email Support'],
          queue: 'standard',
        },
        {
          id: 'pro',
          name: 'Professional',
          price: 299,
          minutes: 5000,
          concurrentTasks: 10,
          features: ['All Basic features', 'High Quality Lip Sync', 'Bulk Import', 'Dedicated Support', 'API Access'],
          queue: 'priority',
        },
        {
          id: 'enterprise',
          name: 'Enterprise',
          price: 'custom',
          minutes: 100000,
          concurrentTasks: 50,
          features: ['All Pro features', 'Dedicated GPU', 'Custom Models', 'SLA', 'On-prem option'],
          queue: 'dedicated',
        },
      ],
    });
  });

  router.post('/auth/login', (req: Request, res: Response) => {
    const { email, password } = req.body as { email: string; password: string };
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }
    res.json({
      token: `token_${uuidv4()}`,
      user: {
        id: 'default-user',
        email,
        name: email.split('@')[0],
        tenantId: 'default-tenant',
        role: 'admin',
      },
      tenant: {
        id: 'default-tenant',
        name: 'Default Tenant',
        plan: 'pro',
      },
    });
  });

  return router;
}
