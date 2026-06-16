"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createBillingRoutes = createBillingRoutes;
const express_1 = require("express");
const zod_1 = require("zod");
const uuid_1 = require("uuid");
const CreateTenantSchema = zod_1.z.object({
    name: zod_1.z.string(),
    plan: zod_1.z.enum(['free', 'basic', 'pro', 'enterprise']),
    quotaMinutes: zod_1.z.number().default(0),
    maxConcurrentTasks: zod_1.z.number().optional(),
});
const EstimateCostSchema = zod_1.z.object({
    tenantId: zod_1.z.string(),
    taskId: zod_1.z.string().optional(),
    estimatedMinutes: zod_1.z.number(),
    sourceLang: zod_1.z.string(),
    targetLanguages: zod_1.z.array(zod_1.z.string()),
    includeLipSync: zod_1.z.boolean().default(true),
    includeSubtitles: zod_1.z.boolean().default(true),
    segmentCount: zod_1.z.number().optional(),
    avgCharsPerSegment: zod_1.z.number().optional(),
});
const RecordUsageSchema = zod_1.z.object({
    tenantId: zod_1.z.string(),
    taskId: zod_1.z.string(),
    metric: zod_1.z.string(),
    quantity: zod_1.z.number(),
    unit: zod_1.z.string(),
    unitPrice: zod_1.z.number(),
    totalAmount: zod_1.z.number(),
    currency: zod_1.z.string().default('USD'),
    language: zod_1.z.string().optional(),
    nodeId: zod_1.z.string().optional(),
    providerId: zod_1.z.string().optional(),
    description: zod_1.z.string(),
});
const AddFundsSchema = zod_1.z.object({
    tenantId: zod_1.z.string(),
    amount: zod_1.z.number().positive(),
    currency: zod_1.z.string().default('USD'),
});
function createBillingRoutes(repository) {
    const router = (0, express_1.Router)();
    router.post('/tenants', (req, res) => {
        const parseResult = CreateTenantSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const { name, plan, quotaMinutes, maxConcurrentTasks } = parseResult.data;
        const planDefaults = {
            free: { concurrent: 1, priority: 1, quota: 60 },
            basic: { concurrent: 3, priority: 5, quota: 500 },
            pro: { concurrent: 10, priority: 10, quota: 5000 },
            enterprise: { concurrent: 50, priority: 100, quota: 100000 },
        };
        const defaults = planDefaults[plan];
        const tenant = {
            id: `tenant_${(0, uuid_1.v4)().slice(0, 8)}`,
            name,
            plan,
            maxConcurrentTasks: maxConcurrentTasks ?? defaults.concurrent,
            priority: defaults.priority,
            quotaMinutes: quotaMinutes || defaults.quota,
            usedMinutes: 0,
            createdAt: new Date(),
            features: plan === 'enterprise' ? ['all'] : plan === 'pro' ? ['advanced_lip_sync', 'batch', 'priority_queue'] : plan === 'basic' ? ['standard'] : ['free_tier'],
        };
        repository.saveTenant(tenant);
        repository.setBalance(tenant.id, plan === 'enterprise' ? 0 : plan === 'pro' ? 500 : plan === 'basic' ? 50 : 0, 'USD');
        res.status(201).json({ tenant });
    });
    router.get('/tenants', (_req, res) => {
        res.json({ tenants: repository.listTenants(), count: repository.listTenants().length });
    });
    router.get('/tenants/:id', (req, res) => {
        const t = repository.getTenant(req.params.id);
        if (!t)
            return res.status(404).json({ error: 'Tenant not found' });
        const balance = repository.getBalance(req.params.id);
        const quota = repository.getQuota(req.params.id);
        const queueStatus = repository.canStartTask(req.params.id);
        res.json({ tenant: t, balance, quota, queueStatus });
    });
    router.get('/balances/:tenantId', (req, res) => {
        const b = repository.getBalance(req.params.tenantId);
        if (!b)
            return res.status(404).json({ error: 'Balance not found' });
        res.json({ balance: b });
    });
    router.post('/balances/add-funds', (req, res) => {
        const parseResult = AddFundsSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const { tenantId, amount } = parseResult.data;
        const b = repository.addFunds(tenantId, amount);
        if (!b)
            return res.status(404).json({ error: 'Tenant not found' });
        res.json({ balance: b, added: amount });
    });
    router.post('/costs/estimate', (req, res) => {
        const parseResult = EstimateCostSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const taskId = parseResult.data.taskId ?? `task_${Date.now()}`;
        const estimate = repository.estimateCost({ ...parseResult.data, taskId });
        res.json({ estimate });
    });
    router.post('/usage/record', (req, res) => {
        const parseResult = RecordUsageSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const record = repository.recordUsage(parseResult.data);
        res.status(201).json({ record });
    });
    router.get('/usage/:tenantId', (req, res) => {
        const { tenantId } = req.params;
        const { metric, startDate, endDate } = req.query;
        const records = repository.getUsage(tenantId, {
            metric: metric,
            startDate: startDate ? new Date(startDate) : undefined,
            endDate: endDate ? new Date(endDate) : undefined,
        });
        const summary = repository.getUsageSummary(tenantId);
        res.json({
            records,
            summary,
            count: records.length,
            totalQuantity: records.reduce((s, r) => s + r.quantity, 0),
        });
    });
    router.get('/quotas/:tenantId', (req, res) => {
        const q = repository.getQuota(req.params.tenantId);
        if (!q)
            return res.status(404).json({ error: 'Quota not found' });
        res.json({
            quota: q,
            percentUsed: q.minutesPerMonth > 0 ? (q.usedMinutesThisMonth / q.minutesPerMonth) * 100 : 0,
        });
    });
    router.post('/invoices/generate', (req, res) => {
        const { tenantId, periodStart, periodEnd } = req.body;
        const invoice = repository.generateInvoice(tenantId, new Date(periodStart), new Date(periodEnd));
        res.status(201).json({ invoice });
    });
    router.get('/invoices/:tenantId', (req, res) => {
        const { tenantId } = req.params;
        const { status } = req.query;
        const invoices = repository.getInvoices(tenantId, status);
        const totalOutstanding = invoices
            .filter(i => i.status === 'pending')
            .reduce((s, i) => s + i.totalAmount, 0);
        res.json({
            invoices,
            count: invoices.length,
            totalOutstanding,
            totalPaid: invoices.filter(i => i.status === 'paid').reduce((s, i) => s + i.totalAmount, 0),
        });
    });
    router.post('/invoices/:tenantId/:invoiceId/pay', (req, res) => {
        const { tenantId, invoiceId } = req.params;
        const inv = repository.payInvoice(tenantId, invoiceId);
        if (!inv)
            return res.status(404).json({ error: 'Invoice not found' });
        res.json({ invoice: inv });
    });
    router.post('/queue/enqueue', (req, res) => {
        const { taskId, tenantId, priority = 5 } = req.body;
        const check = repository.canStartTask(tenantId);
        if (!check.allowed) {
            return res.status(429).json({ queued: false, reason: check.reason });
        }
        const position = repository.enqueueTask(taskId, tenantId, priority);
        repository.updateActiveTaskCount(tenantId, taskId, true);
        res.json({ queued: true, position, queueType: position.queueType });
    });
    router.post('/queue/dequeue', (req, res) => {
        const { taskId, tenantId } = req.body;
        repository.dequeueTask(taskId);
        repository.updateActiveTaskCount(tenantId, taskId, false);
        res.json({ dequeued: true });
    });
    router.get('/queue/position/:tenantId/:taskId', (req, res) => {
        const pos = repository.getQueuePosition(req.params.taskId, req.params.tenantId);
        if (!pos)
            return res.status(404).json({ error: 'Task not in queue' });
        res.json({ position: pos });
    });
    router.get('/queue/:type', (req, res) => {
        const type = req.params.type;
        const queue = repository.getQueue(type);
        res.json({ queue });
    });
    router.get('/pricing', (_req, res) => {
        const pricing = repository.pricingTiers;
        const byPlan = {};
        for (const p of pricing) {
            if (!byPlan[p.plan])
                byPlan[p.plan] = [];
            byPlan[p.plan].push(p);
        }
        res.json({ tiers: pricing, byPlan, plans: Object.keys(byPlan) });
    });
    router.get('/queue/check/:tenantId', (req, res) => {
        const result = repository.canStartTask(req.params.tenantId);
        res.json(result);
    });
    return router;
}
//# sourceMappingURL=billing.js.map