import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Tenant } from '@videoloc/common';
import type { PricingTierPlan } from '@videoloc/common';
import { v4 as uuidv4 } from 'uuid';
import type { BillingRepository } from '../repository/billing-repo';

const CreateTenantSchema = z.object({
  name: z.string(),
  plan: z.enum(['free', 'basic', 'pro', 'enterprise']),
  quotaMinutes: z.number().default(0),
  maxConcurrentTasks: z.number().optional(),
});

const EstimateCostSchema = z.object({
  tenantId: z.string(),
  taskId: z.string().optional(),
  estimatedMinutes: z.number(),
  sourceLang: z.string(),
  targetLanguages: z.array(z.string()),
  includeLipSync: z.boolean().default(true),
  includeSubtitles: z.boolean().default(true),
  segmentCount: z.number().optional(),
  avgCharsPerSegment: z.number().optional(),
});

const RecordUsageSchema = z.object({
  tenantId: z.string(),
  taskId: z.string(),
  metric: z.string(),
  quantity: z.number(),
  unit: z.string(),
  unitPrice: z.number(),
  totalAmount: z.number(),
  currency: z.string().default('USD'),
  language: z.string().optional(),
  nodeId: z.string().optional(),
  providerId: z.string().optional(),
  description: z.string(),
});

const AddFundsSchema = z.object({
  tenantId: z.string(),
  amount: z.number().positive(),
  currency: z.string().default('USD'),
});

export function createBillingRoutes(repository: BillingRepository): Router {
  const router = Router();

  router.post('/tenants', (req: Request, res: Response) => {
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
    const defaults = planDefaults[plan as keyof typeof planDefaults];

    const tenant: Tenant = {
      id: `tenant_${uuidv4().slice(0, 8)}`,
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

  router.get('/tenants', (_req: Request, res: Response) => {
    res.json({ tenants: repository.listTenants(), count: repository.listTenants().length });
  });

  router.get('/tenants/:id', (req: Request, res: Response) => {
    const t = repository.getTenant(req.params.id);
    if (!t) return res.status(404).json({ error: 'Tenant not found' });
    const balance = repository.getBalance(req.params.id);
    const quota = repository.getQuota(req.params.id);
    const queueStatus = repository.canStartTask(req.params.id);
    res.json({ tenant: t, balance, quota, queueStatus });
  });

  router.get('/balances/:tenantId', (req: Request, res: Response) => {
    const b = repository.getBalance(req.params.tenantId);
    if (!b) return res.status(404).json({ error: 'Balance not found' });
    res.json({ balance: b });
  });

  router.post('/balances/add-funds', (req: Request, res: Response) => {
    const parseResult = AddFundsSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }
    const { tenantId, amount } = parseResult.data;
    const b = repository.addFunds(tenantId, amount);
    if (!b) return res.status(404).json({ error: 'Tenant not found' });
    res.json({ balance: b, added: amount });
  });

  router.post('/costs/estimate', (req: Request, res: Response) => {
    const parseResult = EstimateCostSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }
    const taskId = parseResult.data.taskId ?? `task_${Date.now()}`;
    const estimate = repository.estimateCost({ ...parseResult.data, taskId });
    res.json({ estimate });
  });

  router.post('/usage/record', (req: Request, res: Response) => {
    const parseResult = RecordUsageSchema.safeParse(req.body);
    if (!parseResult.success) {
      return res.status(400).json({ error: parseResult.error.errors });
    }
    const record = repository.recordUsage(parseResult.data as any);
    res.status(201).json({ record });
  });

  router.get('/usage/:tenantId', (req: Request, res: Response) => {
    const { tenantId } = req.params;
    const { metric, startDate, endDate } = req.query;
    const records = repository.getUsage(tenantId, {
      metric: metric as any,
      startDate: startDate ? new Date(startDate as string) : undefined,
      endDate: endDate ? new Date(endDate as string) : undefined,
    });
    const summary = repository.getUsageSummary(tenantId);
    res.json({
      records,
      summary,
      count: records.length,
      totalQuantity: records.reduce((s, r) => s + r.quantity, 0),
    });
  });

  router.get('/quotas/:tenantId', (req: Request, res: Response) => {
    const q = repository.getQuota(req.params.tenantId);
    if (!q) return res.status(404).json({ error: 'Quota not found' });
    res.json({
      quota: q,
      percentUsed: q.minutesPerMonth > 0 ? (q.usedMinutesThisMonth / q.minutesPerMonth) * 100 : 0,
    });
  });

  router.post('/invoices/generate', (req: Request, res: Response) => {
    const { tenantId, periodStart, periodEnd } = req.body as {
      tenantId: string;
      periodStart: string;
      periodEnd: string;
    };
    const invoice = repository.generateInvoice(
      tenantId,
      new Date(periodStart),
      new Date(periodEnd)
    );
    res.status(201).json({ invoice });
  });

  router.get('/invoices/:tenantId', (req: Request, res: Response) => {
    const { tenantId } = req.params;
    const { status } = req.query;
    const invoices = repository.getInvoices(tenantId, status as any);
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

  router.post('/invoices/:tenantId/:invoiceId/pay', (req: Request, res: Response) => {
    const { tenantId, invoiceId } = req.params;
    const inv = repository.payInvoice(tenantId, invoiceId);
    if (!inv) return res.status(404).json({ error: 'Invoice not found' });
    res.json({ invoice: inv });
  });

  router.post('/queue/enqueue', (req: Request, res: Response) => {
    const { taskId, tenantId, priority = 5 } = req.body as {
      taskId: string;
      tenantId: string;
      priority?: number;
    };
    const check = repository.canStartTask(tenantId);
    if (!check.allowed) {
      return res.status(429).json({ queued: false, reason: check.reason });
    }
    const position = repository.enqueueTask(taskId, tenantId, priority);
    repository.updateActiveTaskCount(tenantId, taskId, true);
    res.json({ queued: true, position, queueType: position.queueType });
  });

  router.post('/queue/dequeue', (req: Request, res: Response) => {
    const { taskId, tenantId } = req.body as { taskId: string; tenantId: string };
    repository.dequeueTask(taskId);
    repository.updateActiveTaskCount(tenantId, taskId, false);
    res.json({ dequeued: true });
  });

  router.get('/queue/position/:tenantId/:taskId', (req: Request, res: Response) => {
    const pos = repository.getQueuePosition(req.params.taskId, req.params.tenantId);
    if (!pos) return res.status(404).json({ error: 'Task not in queue' });
    res.json({ position: pos });
  });

  router.get('/queue/:type', (req: Request, res: Response) => {
    const type = req.params.type as 'standard' | 'priority' | 'dedicated';
    const queue = repository.getQueue(type);
    res.json({ queue });
  });

  router.get('/pricing', (_req: Request, res: Response) => {
    const pricing = repository.pricingTiers;
    const byPlan: Record<string, typeof pricing> = {};
    for (const p of pricing) {
      if (!byPlan[p.plan]) byPlan[p.plan] = [];
      byPlan[p.plan].push(p);
    }
    res.json({ tiers: pricing, byPlan, plans: Object.keys(byPlan) });
  });

  router.get('/queue/check/:tenantId', (req: Request, res: Response) => {
    const result = repository.canStartTask(req.params.tenantId);
    res.json(result);
  });

  return router;
}
