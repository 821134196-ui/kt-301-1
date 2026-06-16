import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { StubMediaProcessor } from '@videoloc/common';
import { createMediaRoutes } from './routes/media';
import { MediaRepository } from './repository/media-repo';

export function createApp() {
  const app = express();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 * 1024 },
  });

  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true }));

  const processor = new StubMediaProcessor();
  const repository = new MediaRepository();

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'media-service', timestamp: new Date() });
  });

  app.use('/api/v1/media', createMediaRoutes(processor, repository, upload));

  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = process.env.PORT ?? 3001;
  app.listen(port, () => {
    console.log(`[media-service] listening on port ${port}`);
  });
}
