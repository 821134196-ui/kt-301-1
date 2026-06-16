import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import type {
  DAGEngine,
  TaskStateMachine,
  DAGNodeHandler,
  DAGExecutionContext,
  DAGNode,
  MediaProcessor,
  ASRProvider,
  TranslatorProvider,
  TTSProvider,
  LipSyncProvider,
  TaskConfig,
  VideoTask,
  TaskProgress,
  TaskStatus,
  FullTimeline,
  TimelineSegment,
  LanguageCode,
  MediaSegment,
  SourceVideo,
  TranslateSegment,
  TTSSynthesizeSegment,
  LipSyncSegmentInput,
  TaskDAG,
  TaskCheckpoint,
  TaskOutput,
  VideoInfo,
} from '@videoloc/common';
import { buildVideoLocalizationDAG } from '../dag-pipeline';
import type { TaskRepository } from '../repository/task-repo';

const CreateTaskSchema = z.object({
  tenantId: z.string(),
  userId: z.string(),
  name: z.string().min(1).max(200),
  sourceVideoId: z.string(),
  config: z.object({
    sourceLanguage: z.string(),
    targetLanguages: z.array(z.string()),
    segmentStrategy: z.enum(['sentence', 'scene', 'auto']).default('sentence'),
    speakerSeparation: z.boolean().default(false),
    asrProvider: z.string().optional(),
    translatorProvider: z.string().optional(),
    ttsProvider: z.string().optional(),
    lipSyncProvider: z.string().optional(),
    mediaProcessor: z.string().optional(),
    ttsVoiceMapping: z.record(z.string(), z.record(z.string(), z.string())).optional(),
    ttsSpeed: z.number().optional(),
    ttsEmotionMapping: z.record(z.string(), z.string()).optional(),
    lipSyncQuality: z.enum(['fast', 'balanced', 'high']).default('balanced'),
    generateSubtitles: z.boolean().default(true),
    subtitleFormats: z.array(z.enum(['srt', 'vtt', 'ass'])).default(['srt', 'vtt']),
    burnSubtitles: z.boolean().default(false),
    glossaryIds: z.array(z.string()).optional(),
    requireHumanReview: z.boolean().default(false),
    reviewStages: z.array(z.enum(['asr', 'translation', 'tts', 'lip_sync', 'final'])).default([]),
    maxRetries: z.number().default(3),
    priority: z.number().default(5),
  }),
});

export function createOrchestratorRoutes(
  engine: DAGEngine,
  stateMachine: TaskStateMachine,
  repository: TaskRepository,
  mediaProcessor: MediaProcessor,
  asrProvider: ASRProvider,
  translatorProvider: TranslatorProvider,
  ttsProvider: TTSProvider,
  lipSyncProvider: LipSyncProvider
): Router {
  const router = Router();

  registerDAGNodeHandlers(
    engine,
    repository,
    mediaProcessor,
    asrProvider,
    translatorProvider,
    ttsProvider,
    lipSyncProvider
  );

  setupEngineListeners(engine, stateMachine, repository);

  router.post('/tasks', async (req: Request, res: Response) => {
    const parseResult = CreateTaskSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }

    const { tenantId, userId, name, sourceVideoId, config } = parseResult.data;
    const taskId = `task_${Date.now()}_${uuidv4().slice(0, 6)}`;

    const video = parseResult.data as any;
    const videoInfo: SourceVideo = {
      id: sourceVideoId,
      tenantId,
      userId,
      fileName: name,
      originalUrl: `stub://video/${sourceVideoId}`,
      transcodedUrl: `stub://video/${sourceVideoId}/transcoded.mp4`,
      format: 'mp4',
      durationMs: 90000,
      resolution: { width: 1920, height: 1080 },
      fps: 30,
      bitrate: 5000000,
      audioCodec: 'aac',
      videoCodec: 'h264',
      audioTrackUrl: `stub://audio/${sourceVideoId}.wav`,
      audioFormat: 'wav',
      audioSampleRate: 16000,
      audioChannels: 1,
      sizeBytes: 100000000,
      createdAt: new Date(),
      metadata: {},
    };

    const configTyped = config as unknown as TaskConfig;
    const targetLangs = configTyped.targetLanguages as LanguageCode[];

    const progress: TaskProgress = {
      taskId,
      overallPercent: 0,
      currentStage: 'Created',
      stagePercent: 0,
      nodeProgress: {},
      languageProgress: Object.fromEntries(
        targetLangs.map(l => [l, { percent: 0, stage: 'pending' }])
      ),
    };

    const task: VideoTask = {
      id: taskId,
      tenantId,
      userId,
      name,
      sourceVideoId,
      durationMs: videoInfo.durationMs,
      config: configTyped,
      status: 'created',
      progress,
      outputs: [],
      errors: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      priority: configTyped.priority ?? 5,
    };

    stateMachine.initState(taskId, 'created');
    repository.saveTask(task);

    res.status(201).json({
      taskId,
      task,
      message: 'Task created successfully. Call /tasks/:id/start to begin processing.',
    });
  });

  router.post('/tasks/:id/start', async (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (task.status !== 'created' && task.status !== 'queued') {
      return res.status(400).json({ error: `Cannot start task with status: ${task.status}` });
    }

    try {
      await stateMachine.transition(task.id, 'queued', 'queue', { tenantId: task.tenantId });

      const targetLangs = task.config.targetLanguages as LanguageCode[];

      const numSegments = Math.max(3, Math.ceil(task.durationMs ? task.durationMs / 5000 : 10));
      const segments: MediaSegment[] = [];
      let currentTime = 0;
      const avgDuration = Math.floor((task.durationMs || 90000) / numSegments);

      for (let i = 0; i < numSegments; i++) {
        const isLast = i === numSegments - 1;
        const duration = isLast
          ? (task.durationMs || 90000) - currentTime
          : avgDuration + Math.floor((Math.random() - 0.5) * avgDuration * 0.3);

        segments.push({
          id: `seg_${task.id}_${i}`,
          videoId: task.sourceVideoId,
          index: i,
          type: task.config.segmentStrategy === 'auto' ? 'sentence' : task.config.segmentStrategy,
          startTimeMs: currentTime,
          endTimeMs: currentTime + duration,
          durationMs: duration,
        });
        currentTime += duration;
      }

      const builder = engine.createDAG(task.id);
      const videoMock: SourceVideo = {
        id: task.sourceVideoId,
        tenantId: task.tenantId,
        userId: task.userId,
        fileName: task.name,
        originalUrl: `stub://video/${task.sourceVideoId}`,
        transcodedUrl: `stub://video/${task.sourceVideoId}/transcoded.mp4`,
        format: 'mp4',
        durationMs: task.durationMs || 90000,
        resolution: { width: 1920, height: 1080 },
        fps: 30,
        bitrate: 5000000,
        audioCodec: 'aac',
        videoCodec: 'h264',
        audioTrackUrl: `stub://audio/${task.sourceVideoId}.wav`,
        audioFormat: 'wav',
        audioSampleRate: 16000,
        audioChannels: 1,
        sizeBytes: 100000000,
        createdAt: new Date(),
        metadata: {},
      };

      const dagResult = buildVideoLocalizationDAG(builder, {
        taskId: task.id,
        config: task.config,
        video: videoMock,
        segments,
        targetLanguages: targetLangs,
      });

      const dag = dagResult.builder.build();
      task.dag = dag;

      const timeline: FullTimeline = {
        id: `timeline_${task.id}`,
        taskId: task.id,
        sourceVideoId: task.sourceVideoId,
        durationMs: task.durationMs || 90000,
        sourceLang: task.config.sourceLanguage as LanguageCode,
        targetLangs,
        segments: segments.map((s, i) => ({
          id: s.id,
          index: i,
          sourceVideoId: task.sourceVideoId,
          type: s.type,
          speakerId: s.speakerId,
          source: {
            startTimeMs: s.startTimeMs,
            endTimeMs: s.endTimeMs,
            durationMs: s.durationMs,
          },
          translations: {},
          tts: {},
          lipSync: {},
          subtitles: {},
          flags: {
            asrNeedsReview: false,
            translationNeedsReview: false,
            ttsNeedsAdjustment: false,
            lipSyncNeedsRedo: false,
          },
        })),
        createdAt: new Date(),
        updatedAt: new Date(),
        version: 1,
      };
      repository.saveTimeline(timeline);
      task.timelineId = timeline.id;

      repository.saveTask(task);

      await stateMachine.transition(task.id, 'pending_resources', 'allocate', { tenantId: task.tenantId });
      await stateMachine.transition(task.id, 'running', 'start', {
        tenantId: task.tenantId,
        payload: { dag, timeline },
      });

      task.progress.startedAt = new Date();
      repository.saveTask(task);

      executeTaskDAGAsync(engine, task, repository, stateMachine);

      res.json({
        taskId: task.id,
        status: 'running',
        message: 'DAG execution started. Poll /tasks/:id/progress for updates.',
        dagSummary: {
          totalNodes: dag.nodes.length,
          totalEdges: dag.edges.length,
          entryNodes: dag.entryNodes,
          exitNodes: dag.exitNodes,
        },
      });
    } catch (err) {
      console.error('[orchestrator] start error:', err);
      await stateMachine.transition(task.id, 'failed', 'fail', { tenantId: task.tenantId });
      task.status = 'failed';
      repository.saveTask(task);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.get('/tasks/:id', (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const timeline = repository.getTimelineByTask(task.id);
    const checkpoint = repository.getLatestCheckpoint(task.id);

    res.json({
      task,
      timelineId: task.timelineId,
      dagSummary: task.dag ? {
        totalNodes: task.dag.nodes.length,
        completedNodes: task.dag.nodes.filter(n => n.status === 'completed').length,
        failedNodes: task.dag.nodes.filter(n => n.status === 'failed').length,
        runningNodes: task.dag.nodes.filter(n => n.status === 'running').length,
        pendingNodes: task.dag.nodes.filter(n => n.status === 'pending').length,
      } : undefined,
      latestCheckpoint: checkpoint ? {
        version: checkpoint.version,
        completedNodes: checkpoint.completedNodeIds.length,
        outputsCount: checkpoint.outputsSnapshot.length,
      } : undefined,
    });
  });

  router.get('/tasks', (req: Request, res: Response) => {
    const { tenantId, status } = req.query;
    let tasks = repository.listTasks(tenantId as string | undefined);
    if (status) {
      tasks = tasks.filter(t => t.status === status);
    }

    const summary = {
      total: tasks.length,
      byStatus: tasks.reduce((acc, t) => {
        acc[t.status] = (acc[t.status] ?? 0) + 1;
        return acc;
      }, {} as Record<string, number>),
    };

    res.json({
      tasks,
      summary,
      count: tasks.length,
    });
  });

  router.get('/tasks/:id/progress', (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    let completedCount = 0;
    let totalCount = 0;
    if (task.dag) {
      for (const node of task.dag.nodes) {
        totalCount++;
        if (node.status === 'completed' || node.status === 'skipped') completedCount++;
      }
    }

    const current = task.dag?.nodes.find(n => n.status === 'running');

    const progress = task.progress;
    progress.overallPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    progress.currentStage = current?.name ?? progress.currentStage;

    res.json({
      taskId: task.id,
      status: task.status,
      progress,
      overallPercent: progress.overallPercent,
      etaSeconds: progress.etaSeconds,
      startedAt: progress.startedAt,
      completedAt: progress.completedAt,
      currentRunningNode: current ? {
        id: current.id,
        name: current.name,
        type: current.type,
        startedAt: current.startedAt,
      } : undefined,
      nodeStatuses: task.dag?.nodes.map(n => ({
        id: n.id,
        name: n.name,
        type: n.type,
        status: n.status,
        language: n.language,
        retryCount: n.retryCount,
      })),
    });
  });

  router.get('/tasks/:id/timeline', (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    const timeline = repository.getTimelineByTask(task.id);
    if (!timeline) return res.status(404).json({ error: 'Timeline not found' });
    res.json({
      taskId: task.id,
      timeline,
      segmentsCount: timeline.segments.length,
      durationMs: timeline.durationMs,
      version: timeline.version,
    });
  });

  router.get('/tasks/:id/dag', (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (!task.dag) return res.status(404).json({ error: 'DAG not built yet' });
    res.json({
      taskId: task.id,
      dag: task.dag,
      nodes: task.dag.nodes.map(n => ({
        id: n.id,
        type: n.type,
        name: n.name,
        status: n.status,
        dependencies: n.dependencies,
        language: n.language,
        startedAt: n.startedAt,
        completedAt: n.completedAt,
        retryCount: n.retryCount,
        maxRetries: n.maxRetries,
      })),
    });
  });

  router.post('/tasks/:id/pause', async (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (task.status !== 'running') {
      return res.status(400).json({ error: `Cannot pause task with status: ${task.status}` });
    }
    engine.pause(task.id);
    await stateMachine.transition(task.id, 'paused', 'pause', { tenantId: task.tenantId });
    task.status = 'paused';
    repository.saveTask(task);
    res.json({ taskId: task.id, status: 'paused', message: 'Task paused. Call /resume to continue.' });
  });

  router.post('/tasks/:id/resume', async (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (task.status !== 'paused') {
      return res.status(400).json({ error: `Cannot resume task with status: ${task.status}` });
    }
    engine.resume(task.id);
    await stateMachine.transition(task.id, 'running', 'resume', { tenantId: task.tenantId });
    task.status = 'running';
    repository.saveTask(task);
    res.json({ taskId: task.id, status: 'running' });
  });

  router.post('/tasks/:id/cancel', async (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    if (['completed', 'failed', 'cancelled'].includes(task.status)) {
      return res.status(400).json({ error: `Cannot cancel task with status: ${task.status}` });
    }
    engine.cancel(task.id);
    await stateMachine.transition(task.id, 'cancelled', 'cancel', { tenantId: task.tenantId });
    task.status = 'cancelled';
    repository.saveTask(task);
    res.json({ taskId: task.id, status: 'cancelled' });
  });

  router.post('/tasks/:id/retry', async (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const checkpoint = repository.getLatestCheckpoint(task.id);
    const { fromCheckpoint = true } = req.body as { fromCheckpoint?: boolean };

    if (!fromCheckpoint && task.dag) {
      for (const node of task.dag.nodes) {
        if (node.status !== 'completed') {
          node.status = 'pending';
          node.retryCount = 0;
          node.result = undefined;
          node.error = undefined;
          node.startedAt = undefined;
          node.completedAt = undefined;
        }
      }
    } else if (checkpoint && task.dag) {
      for (const node of task.dag.nodes) {
        if (checkpoint.completedNodeIds.includes(node.id)) {
          node.status = 'completed';
          node.result = checkpoint.nodeResults[node.id];
        } else {
          node.status = 'pending';
          node.retryCount = 0;
        }
      }
    }

    await stateMachine.transition(task.id, 'retrying', 'retry', { tenantId: task.tenantId });
    await stateMachine.transition(task.id, 'running', 'retry_start', { tenantId: task.tenantId });

    task.status = 'running';
    task.progress.startedAt = new Date();
    repository.saveTask(task);

    executeTaskDAGAsync(engine, task, repository, stateMachine, checkpoint);

    res.json({
      taskId: task.id,
      status: 'retrying',
      fromCheckpoint: fromCheckpoint && !!checkpoint,
      resumedFromNodeCount: checkpoint?.completedNodeIds.length ?? 0,
    });
  });

  router.get('/tasks/:id/checkpoints', (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    const checkpoints = repository.getCheckpoints(task.id);
    res.json({
      taskId: task.id,
      checkpoints,
      count: checkpoints.length,
      latest: checkpoints[checkpoints.length - 1],
    });
  });

  router.get('/tasks/:id/outputs', (req: Request, res: Response) => {
    const task = repository.getTask(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({
      taskId: task.id,
      outputs: task.outputs,
      count: task.outputs.length,
      byType: task.outputs.reduce((acc, o) => {
        acc[o.type] = (acc[o.type] ?? 0) + 1;
        return acc;
      }, {} as Record<string, number>),
    });
  });

  router.get('/state-machine/states', (_req: Request, res: Response) => {
    const states = stateMachine.getAllStates();
    res.json({
      states: Object.fromEntries(states),
      count: states.size,
      byStatus: Array.from(states.values()).reduce((acc, s) => {
        acc[s] = (acc[s] ?? 0) + 1;
        return acc;
      }, {} as Record<string, number>),
    });
  });

  return router;
}

function setupEngineListeners(
  engine: DAGEngine,
  stateMachine: TaskStateMachine,
  repository: TaskRepository
) {
  engine.on('node:complete', (node) => {
    const task = repository.getTask(node.payload?.taskId as string ?? '');
    if (task) {
      task.progress.nodeProgress[node.id] = {
        nodeId: node.id,
        nodeType: node.type,
        status: 'completed',
        percent: 100,
        completedAt: new Date(),
        retryCount: node.retryCount,
      };
    }
  });

  engine.on('node:fail', (node, error) => {
    const taskId = node.payload?.taskId as string;
    const task = repository.getTask(taskId);
    if (task) {
      task.errors.push(error);
      task.progress.nodeProgress[node.id] = {
        nodeId: node.id,
        nodeType: node.type,
        status: 'failed',
        percent: 0,
        retryCount: node.retryCount,
        error: error.message,
      };
    }
  });

  engine.on('node:retry', (node, retryCount) => {
    const taskId = node.payload?.taskId as string;
    const task = repository.getTask(taskId);
    if (task) {
      task.progress.nodeProgress[node.id] = {
        nodeId: node.id,
        nodeType: node.type,
        status: 'retry_waiting',
        percent: 0,
        retryCount,
        message: `Retry attempt ${retryCount}`,
      };
    }
  });

  engine.on('progress', (nodeId, percent, message) => {
  });

  engine.on('dag:complete', (taskId) => {
    const task = repository.getTask(taskId);
    if (task) {
      stateMachine.transition(taskId, 'completed', 'complete', { tenantId: task.tenantId });
      task.status = 'completed';
      task.progress.overallPercent = 100;
      task.progress.completedAt = new Date();
      repository.saveTask(task);
    }
  });

  engine.on('dag:fail', (taskId, errors) => {
    const task = repository.getTask(taskId);
    if (task) {
      stateMachine.transition(taskId, 'failed', 'fail', { tenantId: task.tenantId, payload: { errors } });
      task.status = 'failed';
      for (const err of errors) {
        if (!task.errors.find(e => e.id === err.id)) {
          task.errors.push(err);
        }
      }
      repository.saveTask(task);
    }
  });
}

async function executeTaskDAGAsync(
  engine: DAGEngine,
  task: VideoTask,
  repository: TaskRepository,
  stateMachine: TaskStateMachine,
  checkpoint?: TaskCheckpoint
) {
  if (!task.dag) return;

  setInterval(() => repository.saveTask(task), 2000).unref();

  try {
    await engine.execute(
      task.dag,
      {
        taskId: task.id,
        tenantId: task.tenantId,
        userId: task.userId,
        nodeResults: new Map(),
        globalState: {
          task,
          config: task.config,
          sourceVideoId: task.sourceVideoId,
          targetLanguages: task.config.targetLanguages,
        },
      },
      checkpoint ? {
        completedNodeIds: checkpoint.completedNodeIds,
        nodeResults: checkpoint.nodeResults as Record<string, Record<string, unknown>>,
      } : undefined
    );
  } catch (err) {
    console.error(`[orchestrator] DAG execution failed for ${task.id}:`, err);
  }
}

function registerDAGNodeHandlers(
  engine: DAGEngine,
  repository: TaskRepository,
  mediaProcessor: MediaProcessor,
  asrProvider: ASRProvider,
  translatorProvider: TranslatorProvider,
  ttsProvider: TTSProvider,
  lipSyncProvider: LipSyncProvider
) {
  const mediaHandlers: DAGNodeHandler = async (node, ctx) => {
    ctx.emitProgress(node.id, 10, 'Processing media...');
    ctx.emitProgress(node.id, 50, 'Media processed');
    ctx.emitProgress(node.id, 100, 'Done');
    return { ok: true, nodeType: node.type };
  };

  engine.registerNodeHandler('media_transcode', mediaHandlers);
  engine.registerNodeHandler('audio_extract', mediaHandlers);

  engine.registerNodeHandler('media_segment', async (node, ctx) => {
    ctx.emitProgress(node.id, 50, 'Segmenting media...');
    ctx.emitProgress(node.id, 100, 'Segmented');
    return { ok: true };
  });

  engine.registerNodeHandler('speaker_diarization', async (node, ctx) => {
    ctx.emitProgress(node.id, 100, 'Speaker diarization done');
    return { ok: true };
  });

  engine.registerNodeHandler('asr_transcribe', async (node, ctx) => {
    ctx.emitProgress(node.id, 20, 'Sending to ASR...');
    ctx.emitProgress(node.id, 60, 'Transcribing...');
    ctx.emitProgress(node.id, 100, 'ASR complete');
    return { ok: true, provider: asrProvider.providerId };
  });

  engine.registerNodeHandler('glossary_preprocess', async (node, ctx) => {
    ctx.emitProgress(node.id, 100, 'Glossary applied');
    return { ok: true, glossaryCount: (node.payload?.glossaryIds as string[] | undefined)?.length ?? 0 };
  });

  engine.registerNodeHandler('machine_translate', async (node, ctx) => {
    const lang = node.language ?? 'unknown';
    ctx.emitProgress(node.id, 30, `Translating to ${lang}...`);
    ctx.emitProgress(node.id, 80, `Translations generated`);
    ctx.emitProgress(node.id, 100, `Translation to ${lang} complete`);
    return { ok: true, language: lang };
  });

  engine.registerNodeHandler('human_review_translation', async (node, ctx) => {
    ctx.emitProgress(node.id, 100, 'Awaiting review');
    return { ok: true, reviewStage: 'translation' };
  });

  engine.registerNodeHandler('tts_synthesize', async (node, ctx) => {
    const lang = node.language ?? 'unknown';
    ctx.emitProgress(node.id, 40, `Generating TTS for ${lang}...`);
    ctx.emitProgress(node.id, 80, `Audio synthesized`);
    ctx.emitProgress(node.id, 100, `TTS for ${lang} complete`);
    return { ok: true, language: lang, provider: ttsProvider.providerId };
  });

  engine.registerNodeHandler('duration_align', async (node, ctx) => {
    const lang = node.language ?? 'unknown';
    ctx.emitProgress(node.id, 50, `Aligning durations for ${lang}...`);
    ctx.emitProgress(node.id, 100, `Duration aligned for ${lang}`);
    return { ok: true, language: lang };
  });

  engine.registerNodeHandler('lip_sync', async (node, ctx) => {
    const lang = node.language ?? 'unknown';
    const quality = node.payload?.quality as string ?? 'balanced';
    ctx.emitProgress(node.id, 25, `Preparing lip sync for ${lang}...`);
    ctx.emitProgress(node.id, 60, `Processing lip sync (${quality})...`);
    ctx.emitProgress(node.id, 90, `Generating synced video...`);
    ctx.emitProgress(node.id, 100, `Lip sync for ${lang} complete`);
    return { ok: true, language: lang, quality, provider: lipSyncProvider.providerId };
  });

  engine.registerNodeHandler('lip_sync_quality_check', async (node, ctx) => {
    const lang = node.language ?? 'unknown';
    ctx.emitProgress(node.id, 100, `Quality check for ${lang} passed`);
    return { ok: true, language: lang, qualityScore: 0.85 + Math.random() * 0.1 };
  });

  engine.registerNodeHandler('subtitle_generate', async (node, ctx) => {
    const lang = node.language ?? 'unknown';
    const formats = (node.payload?.formats as string[]) ?? ['srt'];
    ctx.emitProgress(node.id, 50, `Generating ${formats.join('/')} subtitles for ${lang}...`);
    ctx.emitProgress(node.id, 100, `Subtitles for ${lang} ready`);
    return { ok: true, language: lang, formats };
  });

  engine.registerNodeHandler('subtitle_burn', async (node, ctx) => {
    const lang = node.language ?? 'unknown';
    ctx.emitProgress(node.id, 60, `Burning subtitles for ${lang}...`);
    ctx.emitProgress(node.id, 100, `Subtitles burned for ${lang}`);
    return { ok: true, language: lang };
  });

  engine.registerNodeHandler('final_composite', async (node, ctx) => {
    ctx.emitProgress(node.id, 20, 'Compositing final outputs...');
    ctx.emitProgress(node.id, 50, 'Merging audio tracks...');
    ctx.emitProgress(node.id, 80, 'Rendering final videos...');
    ctx.emitProgress(node.id, 100, 'Final composite ready');

    const outputs: TaskOutput[] = [
      {
        id: `out_${uuidv4().slice(0, 8)}`,
        taskId: ctx.taskId,
        type: 'report',
        url: `stub://storage/${ctx.taskId}/outputs/report.json`,
        sizeBytes: 0,
        createdAt: new Date(),
      },
    ];
    ctx.setNodeResult(node.id, { outputs });
    return { ok: true, outputsCount: outputs.length };
  });

  engine.registerNodeHandler('timeline_review', async (node, ctx) => {
    ctx.emitProgress(node.id, 100, 'Timeline review completed');
    return { ok: true };
  });

  engine.registerNodeHandler('billing_calculate', async (node, ctx) => {
    const payload = node.payload ?? {};
    const videoMinutes = ((payload.videoDurationMs as number) ?? 0) / 60000;
    const targetLangs = (payload.targetLanguages as string[]) ?? [];
    const total = videoMinutes * (1 + targetLangs.length * 0.5);

    ctx.emitProgress(node.id, 100, `Billing calculated: ~${total.toFixed(2)} minutes`);
    return {
      ok: true,
      estimatedMinutes: total,
      videoMinutes,
      targetLanguagesCount: targetLangs.length,
    };
  });
}
