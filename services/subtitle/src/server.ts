import express from 'express';
import cors from 'cors';
import { createSubtitleRoutes } from './routes/subtitle';
import { SubtitleRepository } from './repository/subtitle-repo';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true }));

  const repository = new SubtitleRepository();

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'subtitle-service', timestamp: new Date() });
  });

  app.use('/api/v1/subtitle', createSubtitleRoutes(repository));

  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = process.env.PORT ?? 3004;
  app.listen(port, () => {
    console.log(`[subtitle-service] listening on port ${port}`);
  });
}
