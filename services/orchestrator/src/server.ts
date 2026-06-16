import express from 'express';
import cors from 'cors';
import {
  DAGEngine,
  TaskDAGBuilder,
  TaskStateMachine,
  StubMediaProcessor,
  StubASRProvider,
  StubTranslatorProvider,
  StubTTSProvider,
  StubLipSyncProvider,
  type TaskConfig,
  type VideoTask,
  type TaskProgress,
  type TaskNodeType,
  type DAGNode,
  type TaskStatus,
  type TaskDAG,
  type TaskCheckpoint,
  type FullTimeline,
  type TimelineSegment,
  type LanguageCode,
} from '@videoloc/common';
import { v4 as uuidv4 } from 'uuid';
import { createOrchestratorRoutes } from './routes/orchestrator';
import { TaskRepository } from './repository/task-repo';
import { buildVideoLocalizationDAG } from './dag-pipeline';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '100mb' }));
  app.use(express.urlencoded({ extended: true }));

  const engine = new DAGEngine({ maxParallelism: 8, defaultMaxRetries: 3 });
  const stateMachine = new TaskStateMachine();
  const repository = new TaskRepository();

  const mediaProcessor = new StubMediaProcessor();
  const asrProvider = new StubASRProvider();
  const translatorProvider = new StubTranslatorProvider();
  const ttsProvider = new StubTTSProvider();
  const lipSyncProvider = new StubLipSyncProvider();

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'orchestrator-service', timestamp: new Date() });
  });

  app.use(
    '/api/v1/orchestrator',
    createOrchestratorRoutes(
      engine,
      stateMachine,
      repository,
      mediaProcessor,
      asrProvider,
      translatorProvider,
      ttsProvider,
      lipSyncProvider
    )
  );

  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = process.env.PORT ?? 3005;
  app.listen(port, () => {
    console.log(`[orchestrator-service] listening on port ${port}`);
  });
}
