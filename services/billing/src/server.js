"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const billing_1 = require("./routes/billing");
const billing_repo_1 = require("./repository/billing-repo");
function createApp() {
    const app = (0, express_1.default)();
    app.use((0, cors_1.default)());
    app.use(express_1.default.json({ limit: '50mb' }));
    app.use(express_1.default.urlencoded({ extended: true }));
    const repository = new billing_repo_1.BillingRepository();
    app.get('/health', (_req, res) => {
        res.json({ status: 'ok', service: 'billing-service', timestamp: new Date() });
    });
    app.use('/api/v1/billing', (0, billing_1.createBillingRoutes)(repository));
    return app;
}
if (require.main === module) {
    const app = createApp();
    const port = process.env.PORT ?? 3007;
    app.listen(port, () => {
        console.log(`[billing-service] listening on port ${port}`);
    });
}
//# sourceMappingURL=server.js.map