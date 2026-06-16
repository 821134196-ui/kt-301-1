"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const common_1 = require("@videoloc/common");
const transcription_1 = require("./routes/transcription");
const transcription_repo_1 = require("./repository/transcription-repo");
function createApp() {
    const app = (0, express_1.default)();
    app.use((0, cors_1.default)());
    app.use(express_1.default.json({ limit: '50mb' }));
    app.use(express_1.default.urlencoded({ extended: true }));
    const asrProvider = new common_1.StubASRProvider();
    const translatorProvider = new common_1.StubTranslatorProvider();
    const repository = new transcription_repo_1.TranscriptionRepository();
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
    app.use('/api/v1/transcription', (0, transcription_1.createTranscriptionRoutes)(asrProvider, translatorProvider, repository));
    return app;
}
if (require.main === module) {
    const app = createApp();
    const port = process.env.PORT ?? 3002;
    app.listen(port, () => {
        console.log(`[transcription-service] listening on port ${port}`);
    });
}
//# sourceMappingURL=server.js.map