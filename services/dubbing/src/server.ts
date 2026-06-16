import express from 'express';
import cors from 'cors';
import { StubTTSProvider, StubLipSyncProvider, TimelineAligner } from '@videoloc/common';
import { createDubbingRoutes } from './routes/dubbing';
import { DubbingRepository } from './repository/dubbing-repo';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true }));

  const ttsProvider = new StubTTSProvider();
  const lipSyncProvider = new StubLipSyncProvider();
  const timelineAligner = new TimelineAligner();
  const repository = new DubbingRepository();

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'dubbing-service', timestamp: new Date() });
  });

  app.use('/api/v1/dubbing', createDubbingRoutes(ttsProvider, lipSyncProvider, timelineAligner, repository));

  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = process.env.PORT ?? 3003;
  app.listen(port, () => {
    console.log(`[dubbing-service] listening on port ${port}`);
  });
}
