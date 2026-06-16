import express from 'express';
import cors from 'cors';
import { StubASRProvider, StubTranslatorProvider } from '@videoloc/common';
import { createTranscriptionRoutes } from './routes/transcription';
import { TranscriptionRepository } from './repository/transcription-repo';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true }));

  const asrProvider = new StubASRProvider();
  const translatorProvider = new StubTranslatorProvider();
  const repository = new TranscriptionRepository();

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'transcription-service', timestamp: new Date() });
  });

  app.get('/providers/asr/health', async (_req, res) => {
    const h = await asrProvider.checkHealth();
    res.json(h);
  });

  app.get('/providers/translator/health', async (_req, res) => {
    const h = await translatorProvider.checkHealth();
    res.json(h);
  });

  app.use('/api/v1/transcription', createTranscriptionRoutes(asrProvider, translatorProvider, repository));

  return app;
}

if (require.main === module) {
  const app = createApp();
  const port = process.env.PORT ?? 3002;
  app.listen(port, () => {
    console.log(`[transcription-service] listening on port ${port}`);
  });
}
