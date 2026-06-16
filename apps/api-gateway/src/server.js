"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const http_proxy_middleware_1 = require("http-proxy-middleware");
const gateway_1 = require("./routes/gateway");
const SERVICES = {
    media: process.env.MEDIA_SERVICE_URL ?? 'http://localhost:3001',
    transcription: process.env.TRANSCRIPTION_SERVICE_URL ?? 'http://localhost:3002',
    dubbing: process.env.DUBBING_SERVICE_URL ?? 'http://localhost:3003',
    subtitle: process.env.SUBTITLE_SERVICE_URL ?? 'http://localhost:3004',
    orchestrator: process.env.ORCHESTRATOR_SERVICE_URL ?? 'http://localhost:3005',
    review: process.env.REVIEW_SERVICE_URL ?? 'http://localhost:3006',
    billing: process.env.BILLING_SERVICE_URL ?? 'http://localhost:3007',
};
function createApp() {
    const app = (0, express_1.default)();
    app.use((0, cors_1.default)());
    app.use(express_1.default.json({ limit: '100mb' }));
    app.use(express_1.default.urlencoded({ extended: true }));
    app.use((req, _res, next) => {
        const id = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        req.requestId = id;
        console.log(`[gateway][${id}] ${req.method} ${req.path}`);
        next();
    });
    app.get('/health', async (_req, res) => {
        const statuses = {};
        for (const [name, url] of Object.entries(SERVICES)) {
            try {
                statuses[name] = { url, configured: true };
            }
            catch {
                statuses[name] = { url, configured: true };
            }
        }
        res.json({
            status: 'ok',
            service: 'api-gateway',
            timestamp: new Date(),
            services: statuses,
        });
    });
    app.use((req, _res, next) => {
        const authHeader = req.headers.authorization;
        const apiKey = req.headers['x-api-key'];
        const bypass = (req.path.startsWith('/health') || req.path.startsWith('/api/v1/auth'));
        if (bypass)
            return next();
        req.authContext = {
            authenticated: !!(authHeader || apiKey),
            tenantId: req.headers['x-tenant-id'] ?? 'default-tenant',
            userId: req.headers['x-user-id'] ?? 'default-user',
            role: req.headers['x-user-role'] ?? 'admin',
        };
        next();
    });
    const proxyOptions = {
        changeOrigin: true,
        logLevel: 'warn',
        timeout: 5 * 60 * 1000,
        proxyTimeout: 5 * 60 * 1000,
        onProxyReq: (proxyReq, req) => {
            const ctx = req.authContext;
            if (ctx) {
                proxyReq.setHeader('x-tenant-id', ctx.tenantId);
                proxyReq.setHeader('x-user-id', ctx.userId);
                proxyReq.setHeader('x-user-role', ctx.role);
            }
            proxyReq.setHeader('x-request-id', req.requestId);
        },
        onProxyRes: (proxyRes, req) => {
            proxyRes.headers['x-request-id'] = req.requestId;
        },
        onError: (err, req, res) => {
            console.error(`[gateway] proxy error for ${req.url}:`, err.message);
            if (!res.headersSent) {
                res.status(502).json({
                    error: 'SERVICE_UNAVAILABLE',
                    message: err.message,
                    requestId: req.requestId,
                });
            }
        },
    };
    app.use('/api/v1/media', (0, http_proxy_middleware_1.createProxyMiddleware)({ ...proxyOptions, target: SERVICES.media, pathRewrite: { '^/api/v1/media': '/api/v1/media' } }));
    app.use('/api/v1/transcription', (0, http_proxy_middleware_1.createProxyMiddleware)({ ...proxyOptions, target: SERVICES.transcription }));
    app.use('/api/v1/dubbing', (0, http_proxy_middleware_1.createProxyMiddleware)({ ...proxyOptions, target: SERVICES.dubbing }));
    app.use('/api/v1/subtitle', (0, http_proxy_middleware_1.createProxyMiddleware)({ ...proxyOptions, target: SERVICES.subtitle }));
    app.use('/api/v1/orchestrator', (0, http_proxy_middleware_1.createProxyMiddleware)({ ...proxyOptions, target: SERVICES.orchestrator }));
    app.use('/api/v1/review', (0, http_proxy_middleware_1.createProxyMiddleware)({ ...proxyOptions, target: SERVICES.review }));
    app.use('/api/v1/billing', (0, http_proxy_middleware_1.createProxyMiddleware)({ ...proxyOptions, target: SERVICES.billing }));
    app.use('/api/v1', (0, gateway_1.createGatewayRoutes)(SERVICES));
    app.use('/api/v1/tasks/stream/:taskId/events', (req, res) => {
        const taskId = req.params.taskId;
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.write(`event: connected\ndata: ${JSON.stringify({ taskId, timestamp: new Date() })}\n\n`);
        let counter = 0;
        const interval = setInterval(() => {
            counter++;
            res.write(`event: progress\ndata: ${JSON.stringify({ taskId, percent: Math.min(100, counter * 5), stage: 'processing' })}\n\n`);
            if (counter >= 20) {
                res.write(`event: completed\ndata: ${JSON.stringify({ taskId, timestamp: new Date() })}\n\n`);
                clearInterval(interval);
                res.end();
            }
        }, 2000);
        req.on('close', () => clearInterval(interval));
    });
    app.use('*', (_req, res) => {
        res.status(404).json({
            error: 'ENDPOINT_NOT_FOUND',
            message: 'The requested endpoint does not exist',
            availableRoutes: [
                '/api/v1/media/*',
                '/api/v1/transcription/*',
                '/api/v1/dubbing/*',
                '/api/v1/subtitle/*',
                '/api/v1/orchestrator/*',
                '/api/v1/review/*',
                '/api/v1/billing/*',
                '/health',
            ],
        });
    });
    return app;
}
if (require.main === module) {
    const app = createApp();
    const port = process.env.PORT ?? 3000;
    app.listen(port, () => {
        console.log(`[api-gateway] listening on port ${port}`);
        console.log('[api-gateway] Proxied services:');
        for (const [name, url] of Object.entries(SERVICES)) {
            console.log(`  - ${name}: ${url}`);
        }
    });
}
//# sourceMappingURL=server.js.map