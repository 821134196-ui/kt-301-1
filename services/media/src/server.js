"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const multer_1 = __importDefault(require("multer"));
const common_1 = require("@videoloc/common");
const media_1 = require("./routes/media");
const media_repo_1 = require("./repository/media-repo");
function createApp() {
    const app = (0, express_1.default)();
    const upload = (0, multer_1.default)({
        storage: multer_1.default.memoryStorage(),
        limits: { fileSize: 2 * 1024 * 1024 * 1024 },
    });
    app.use((0, cors_1.default)());
    app.use(express_1.default.json({ limit: '50mb' }));
    app.use(express_1.default.urlencoded({ extended: true }));
    const processor = new common_1.StubMediaProcessor();
    const repository = new media_repo_1.MediaRepository();
    app.get('/health', (_req, res) => {
        res.json({ status: 'ok', service: 'media-service', timestamp: new Date() });
    });
    app.use('/api/v1/media', (0, media_1.createMediaRoutes)(processor, repository, upload));
    return app;
}
if (require.main === module) {
    const app = createApp();
    const port = process.env.PORT ?? 3001;
    app.listen(port, () => {
        console.log(`[media-service] listening on port ${port}`);
    });
}
//# sourceMappingURL=server.js.map