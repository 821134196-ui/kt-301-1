"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const subtitle_1 = require("./routes/subtitle");
const subtitle_repo_1 = require("./repository/subtitle-repo");
function createApp() {
    const app = (0, express_1.default)();
    app.use((0, cors_1.default)());
    app.use(express_1.default.json({ limit: '50mb' }));
    app.use(express_1.default.urlencoded({ extended: true }));
    const repository = new subtitle_repo_1.SubtitleRepository();
    app.get('/health', (_req, res) => {
        res.json({ status: 'ok', service: 'subtitle-service', timestamp: new Date() });
    });
    app.use('/api/v1/subtitle', (0, subtitle_1.createSubtitleRoutes)(repository));
    return app;
}
if (require.main === module) {
    const app = createApp();
    const port = process.env.PORT ?? 3004;
    app.listen(port, () => {
        console.log(`[subtitle-service] listening on port ${port}`);
    });
}
//# sourceMappingURL=server.js.map