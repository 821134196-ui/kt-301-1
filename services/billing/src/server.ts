import express from 'express';
import cors from 'cors';
import { createBillingRoutes } from './routes/billing';
import { BillingRepository } from './repository/billing-repo';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true }));

  const repository = new BillingRepository();

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'billing-service', timestamp: new Date() });
  });

  app.use('/api/v1/billing', createBillingRoutes(repository));

  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = process.env.PORT ?? 3007;
  app.listen(port, () => {
    console.log(`[billing-service] listening on port ${port}`);
  });
}
