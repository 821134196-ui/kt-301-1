"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const common_1 = require("@videoloc/common");
const orchestrator_1 = require("./routes/orchestrator");
const task_repo_1 = require("./repository/task-repo");
function createApp() {
    const app = (0, express_1.default)();
    app.use((0, cors_1.default)());
    app.use(express_1.default.json({ limit: '100mb' }));
    app.use(express_1.default.urlencoded({ extended: true }));
    const engine = new common_1.DAGEngine({ maxParallelism: 8, defaultMaxRetries: 3 });
    const stateMachine = new common_1.TaskStateMachine();
    const repository = new task_repo_1.TaskRepository();
    const mediaProcessor = new common_1.StubMediaProcessor();
    const asrProvider = new common_1.StubASRProvider();
    const translatorProvider = new common_1.StubTranslatorProvider();
    const ttsProvider = new common_1.StubTTSProvider();
    const lipSyncProvider = new common_1.StubLipSyncProvider();
    app.get('/health', (_req, res) => {
        res.json({ status: 'ok', service: 'orchestrator-service', timestamp: new Date() });
    });
    app.use('/api/v1/orchestrator', (0, orchestrator_1.createOrchestratorRoutes)(engine, stateMachine, repository, mediaProcessor, asrProvider, translatorProvider, ttsProvider, lipSyncProvider));
    return app;
}
if (require.main === module) {
    const app = createApp();
    const port = process.env.PORT ?? 3005;
    app.listen(port, () => {
        console.log(`[orchestrator-service] listening on port ${port}`);
    });
}
//# sourceMappingURL=server.js.map