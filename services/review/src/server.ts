import express from 'express';
import cors from 'cors';
import { createReviewRoutes } from './routes/review';
import { ReviewRepository } from './repository/review-repo';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true }));

  const repository = new ReviewRepository();

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'review-service', timestamp: new Date() });
  });

  app.use('/api/v1/review', createReviewRoutes(repository));

  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = process.env.PORT ?? 3006;
  app.listen(port, () => {
    console.log(`[review-service] listening on port ${port}`);
  });
}
