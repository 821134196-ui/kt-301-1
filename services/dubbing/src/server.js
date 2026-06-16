"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const common_1 = require("@videoloc/common");
const dubbing_1 = require("./routes/dubbing");
const dubbing_repo_1 = require("./repository/dubbing-repo");
function createApp() {
    const app = (0, express_1.default)();
    app.use((0, cors_1.default)());
    app.use(express_1.default.json({ limit: '50mb' }));
    app.use(express_1.default.urlencoded({ extended: true }));
    const ttsProvider = new common_1.StubTTSProvider();
    const lipSyncProvider = new common_1.StubLipSyncProvider();
    const timelineAligner = new common_1.TimelineAligner();
    const repository = new dubbing_repo_1.DubbingRepository();
    app.get('/health', (_req, res) => {
        res.json({ status: 'ok', service: 'dubbing-service', timestamp: new Date() });
    });
    app.use('/api/v1/dubbing', (0, dubbing_1.createDubbingRoutes)(ttsProvider, lipSyncProvider, timelineAligner, repository));
    return app;
}
if (require.main === module) {
    const app = createApp();
    const port = process.env.PORT ?? 3003;
    app.listen(port, () => {
        console.log(`[dubbing-service] listening on port ${port}`);
    });
}
//# sourceMappingURL=server.js.map