"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BillingRepository = void 0;
const uuid_1 = require("uuid");
const DEFAULT_PRICING = [
    { id: 'price_free_video', name: 'Free Video Processing', plan: 'free', metric: 'source_video_minutes', unitPrice: 0, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
    { id: 'price_free_asr', name: 'Free ASR', plan: 'free', metric: 'asr_minutes', unitPrice: 0, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
    { id: 'price_basic_video', name: 'Basic Video', plan: 'basic', metric: 'source_video_minutes', unitPrice: 0.05, currency: 'USD', bulkDiscount: [{ threshold: 1000, discountPercent: 10 }], effectiveFrom: new Date('2024-01-01') },
    { id: 'price_basic_asr', name: 'Basic ASR', plan: 'basic', metric: 'asr_minutes', unitPrice: 0.015, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
    { id: 'price_basic_mt', name: 'Basic MT', plan: 'basic', metric: 'translation_characters', unitPrice: 20 / 1000000, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
    { id: 'price_basic_tts', name: 'Basic TTS', plan: 'basic', metric: 'tts_characters', unitPrice: 16 / 1000000, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
    { id: 'price_basic_lipsync', name: 'Basic Lip Sync', plan: 'basic', metric: 'lip_sync_minutes', unitPrice: 0.06, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
    { id: 'price_basic_subtitle', name: 'Basic Subtitles', plan: 'basic', metric: 'subtitle_minutes', unitPrice: 0.01, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
    { id: 'price_pro_video', name: 'Pro Video', plan: 'pro', metric: 'source_video_minutes', unitPrice: 0.04, currency: 'USD', bulkDiscount: [{ threshold: 1000, discountPercent: 15 }, { threshold: 5000, discountPercent: 25 }], effectiveFrom: new Date('2024-01-01') },
    { id: 'price_pro_asr', name: 'Pro ASR', plan: 'pro', metric: 'asr_minutes', unitPrice: 0.012, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
    { id: 'price_pro_mt', name: 'Pro MT', plan: 'pro', metric: 'translation_characters', unitPrice: 15 / 1000000, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
    { id: 'price_pro_tts', name: 'Pro TTS', plan: 'pro', metric: 'tts_characters', unitPrice: 12 / 1000000, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
    { id: 'price_pro_lipsync', name: 'Pro Lip Sync', plan: 'pro', metric: 'lip_sync_minutes', unitPrice: 0.05, currency: 'USD', effectiveFrom: new Date('2024-01-01') },
];
const QUEUE_CONFIG = {
    free: { concurrentLimit: 1, priorityWeight: 1 },
    basic: { concurrentLimit: 3, priorityWeight: 5 },
    pro: { concurrentLimit: 10, priorityWeight: 10 },
    enterprise: { concurrentLimit: 50, priorityWeight: 100 },
};
class BillingRepository {
    tenants = new Map();
    balances = new Map();
    quotas = new Map();
    usageRecords = new Map();
    invoices = new Map();
    pricingTiers = DEFAULT_PRICING;
    queues = new Map();
    activeTasksByTenant = new Map();
    constructor() {
        const defaultTenant = {
            id: 'default-tenant',
            name: 'Default Tenant',
            plan: 'pro',
            maxConcurrentTasks: 10,
            priority: 10,
            quotaMinutes: 10000,
            usedMinutes: 0,
            createdAt: new Date(),
            features: ['all'],
        };
        this.tenants.set(defaultTenant.id, defaultTenant);
        this.setBalance(defaultTenant.id, 1000, 'USD');
    }
    saveTenant(t) {
        this.tenants.set(t.id, t);
        const resetDate = new Date();
        resetDate.setMonth(resetDate.getMonth() + 1);
        this.quotas.set(t.id, {
            tenantId: t.id,
            plan: t.plan,
            minutesPerMonth: t.quotaMinutes,
            usedMinutesThisMonth: t.usedMinutes,
            remainingMinutes: t.quotaMinutes - t.usedMinutes,
            concurrentTasksLimit: t.maxConcurrentTasks,
            activeTasks: 0,
            overageEnabled: t.plan !== 'free',
            overageRatePerMinute: this.getOverageRate(t.plan),
            resetDate,
        });
        return t;
    }
    getTenant(id) {
        return this.tenants.get(id);
    }
    listTenants() {
        return Array.from(this.tenants.values());
    }
    setBalance(tenantId, amount, currency) {
        const b = {
            tenantId,
            currency,
            availableBalance: amount,
            reservedBalance: 0,
            updatedAt: new Date(),
        };
        this.balances.set(tenantId, b);
        return b;
    }
    getBalance(tenantId) {
        return this.balances.get(tenantId);
    }
    addFunds(tenantId, amount) {
        const b = this.balances.get(tenantId);
        if (!b)
            return undefined;
        b.availableBalance += amount;
        b.lastTopUpAt = new Date();
        b.updatedAt = new Date();
        return b;
    }
    reserveBalance(tenantId, amount) {
        const b = this.balances.get(tenantId);
        if (!b)
            return false;
        if (b.availableBalance < amount)
            return false;
        b.availableBalance -= amount;
        b.reservedBalance += amount;
        b.updatedAt = new Date();
        return true;
    }
    releaseReserved(tenantId, amount, charge = true) {
        const b = this.balances.get(tenantId);
        if (!b)
            return false;
        if (b.reservedBalance < amount)
            return false;
        b.reservedBalance -= amount;
        if (!charge)
            b.availableBalance += amount;
        b.updatedAt = new Date();
        return true;
    }
    recordUsage(record) {
        const r = {
            id: `usage_${(0, uuid_1.v4)().slice(0, 10)}`,
            recordedAt: new Date(),
            ...record,
        };
        const arr = this.usageRecords.get(record.tenantId) ?? [];
        arr.push(r);
        this.usageRecords.set(record.tenantId, arr);
        const q = this.quotas.get(record.tenantId);
        if (q && record.metric === 'source_video_minutes') {
            q.usedMinutesThisMonth += record.quantity;
            q.remainingMinutes = Math.max(0, q.minutesPerMonth - q.usedMinutesThisMonth);
        }
        return r;
    }
    getUsage(tenantId, filters) {
        let records = this.usageRecords.get(tenantId) ?? [];
        if (filters?.startDate)
            records = records.filter(r => r.recordedAt >= filters.startDate);
        if (filters?.endDate)
            records = records.filter(r => r.recordedAt <= filters.endDate);
        if (filters?.metric)
            records = records.filter(r => r.metric === filters.metric);
        return records;
    }
    getUsageSummary(tenantId, period) {
        const records = this.getUsage(tenantId);
        const total = records.reduce((s, r) => s + r.totalAmount, 0);
        const byMetric = {};
        for (const r of records) {
            if (!byMetric[r.metric])
                byMetric[r.metric] = { quantity: 0, amount: 0 };
            byMetric[r.metric].quantity += r.quantity;
            byMetric[r.metric].amount += r.totalAmount;
        }
        return { tenantId, totalAmount: total, byMetric, recordCount: records.length, period };
    }
    estimateCost(params) {
        const tenant = this.tenants.get(params.tenantId);
        const plan = tenant?.plan ?? 'basic';
        const lineItems = [];
        const languagesCount = params.targetLanguages.length;
        const estChars = (params.segmentCount ?? 10) * (params.avgCharsPerSegment ?? 100);
        lineItems.push({
            metric: 'source_video_minutes',
            estimatedQuantity: params.estimatedMinutes,
            unitPrice: this.getPrice(plan, 'source_video_minutes'),
            estimatedAmount: params.estimatedMinutes * this.getPrice(plan, 'source_video_minutes'),
            description: 'Source video processing',
        });
        lineItems.push({
            metric: 'asr_minutes',
            estimatedQuantity: params.estimatedMinutes,
            unitPrice: this.getPrice(plan, 'asr_minutes'),
            estimatedAmount: params.estimatedMinutes * this.getPrice(plan, 'asr_minutes'),
            description: 'ASR transcription',
        });
        for (const _lang of params.targetLanguages) {
            lineItems.push({
                metric: 'translation_characters',
                estimatedQuantity: estChars,
                unitPrice: this.getPrice(plan, 'translation_characters'),
                estimatedAmount: estChars * this.getPrice(plan, 'translation_characters'),
                description: `Machine translation`,
            });
            lineItems.push({
                metric: 'tts_characters',
                estimatedQuantity: estChars,
                unitPrice: this.getPrice(plan, 'tts_characters'),
                estimatedAmount: estChars * this.getPrice(plan, 'tts_characters'),
                description: `TTS synthesis`,
            });
        }
        if (params.includeLipSync) {
            lineItems.push({
                metric: 'lip_sync_minutes',
                estimatedQuantity: params.estimatedMinutes * languagesCount,
                unitPrice: this.getPrice(plan, 'lip_sync_minutes'),
                estimatedAmount: params.estimatedMinutes * languagesCount * this.getPrice(plan, 'lip_sync_minutes'),
                description: 'Lip sync processing',
            });
        }
        if (params.includeSubtitles) {
            lineItems.push({
                metric: 'subtitle_minutes',
                estimatedQuantity: params.estimatedMinutes * (languagesCount + 1),
                unitPrice: this.getPrice(plan, 'subtitle_minutes'),
                estimatedAmount: params.estimatedMinutes * (languagesCount + 1) * this.getPrice(plan, 'subtitle_minutes'),
                description: 'Subtitle generation',
            });
        }
        const total = lineItems.reduce((s, l) => s + l.estimatedAmount, 0);
        return {
            taskId: params.taskId,
            estimatedMinutes: params.estimatedMinutes,
            targetLanguages: languagesCount,
            lineItems,
            totalEstimatedAmount: Math.round(total * 10000) / 10000,
            currency: 'USD',
            confidence: params.estimatedMinutes > 0 ? 'high' : 'low',
        };
    }
    generateInvoice(tenantId, periodStart, periodEnd) {
        const usage = this.getUsage(tenantId, { startDate: periodStart, endDate: periodEnd });
        const lineItemsMap = {};
        for (const record of usage) {
            if (!lineItemsMap[record.metric]) {
                lineItemsMap[record.metric] = {
                    id: `line_${record.metric}_${(0, uuid_1.v4)().slice(0, 6)}`,
                    invoiceId: '',
                    metric: record.metric,
                    description: record.description,
                    quantity: 0,
                    unitPrice: record.unitPrice,
                    totalAmount: 0,
                    usageRecordIds: [],
                };
            }
            lineItemsMap[record.metric].quantity += record.quantity;
            lineItemsMap[record.metric].totalAmount += record.totalAmount;
            lineItemsMap[record.metric].usageRecordIds.push(record.id);
        }
        const invoiceId = `inv_${tenantId}_${periodStart.getFullYear()}${String(periodStart.getMonth() + 1).padStart(2, '0')}_${(0, uuid_1.v4)().slice(0, 4)}`;
        const lineItems = Object.values(lineItemsMap);
        const subtotal = lineItems.reduce((s, l) => s + l.totalAmount, 0);
        const taxAmount = subtotal * 0;
        const dueAt = new Date(periodEnd);
        dueAt.setDate(dueAt.getDate() + 30);
        const invoice = {
            id: invoiceId,
            tenantId,
            invoiceNumber: invoiceId.toUpperCase(),
            periodStart,
            periodEnd,
            status: 'pending',
            currency: 'USD',
            subtotal,
            taxAmount,
            totalAmount: subtotal + taxAmount,
            paidAmount: 0,
            lineItems: lineItems.map(li => ({ ...li, invoiceId })),
            createdAt: new Date(),
            dueAt,
        };
        const arr = this.invoices.get(tenantId) ?? [];
        arr.push(invoice);
        this.invoices.set(tenantId, arr);
        return invoice;
    }
    getInvoices(tenantId, status) {
        let arr = this.invoices.get(tenantId) ?? [];
        if (status)
            arr = arr.filter(i => i.status === status);
        return arr;
    }
    payInvoice(tenantId, invoiceId) {
        const arr = this.invoices.get(tenantId);
        const idx = arr?.findIndex(i => i.id === invoiceId);
        if (!arr || idx === undefined || idx < 0)
            return undefined;
        const inv = arr[idx];
        if (this.reserveBalance(tenantId, inv.totalAmount)) {
            this.releaseReserved(tenantId, inv.totalAmount, true);
        }
        inv.status = 'paid';
        inv.paidAmount = inv.totalAmount;
        inv.paidAt = new Date();
        return inv;
    }
    getQuota(tenantId) {
        return this.quotas.get(tenantId);
    }
    updateActiveTaskCount(tenantId, taskId, active) {
        const set = this.activeTasksByTenant.get(tenantId) ?? new Set();
        if (active)
            set.add(taskId);
        else
            set.delete(taskId);
        this.activeTasksByTenant.set(tenantId, set);
        const q = this.quotas.get(tenantId);
        if (q)
            q.activeTasks = set.size;
    }
    canStartTask(tenantId) {
        const t = this.tenants.get(tenantId);
        const q = this.quotas.get(tenantId);
        const b = this.balances.get(tenantId);
        if (!t)
            return { allowed: false, reason: 'Tenant not found' };
        if (!q)
            return { allowed: false, reason: 'Quota not initialized' };
        const active = this.activeTasksByTenant.get(tenantId)?.size ?? 0;
        if (active >= q.concurrentTasksLimit) {
            return { allowed: false, reason: 'Concurrent task limit reached' };
        }
        if (t.plan === 'free' && q.remainingMinutes <= 0) {
            return { allowed: false, reason: 'Free quota exhausted' };
        }
        if (b && t.plan !== 'enterprise' && b.availableBalance < 0.1) {
            return { allowed: false, reason: 'Insufficient balance' };
        }
        const queueType = t.plan === 'enterprise' ? 'dedicated' : t.plan === 'pro' ? 'priority' : 'standard';
        return { allowed: true, queueType };
    }
    enqueueTask(taskId, tenantId, priority) {
        const t = this.tenants.get(tenantId);
        const plan = t?.plan ?? 'basic';
        const queueType = plan === 'enterprise' ? 'dedicated' : plan === 'pro' ? 'priority' : 'standard';
        const effectivePriority = QUEUE_CONFIG[plan].priorityWeight + priority;
        const queue = this.queues.get(queueType) ?? new Map();
        queue.set(taskId, {
            position: queue.size + 1,
            priority: effectivePriority,
            enqueuedAt: new Date(),
        });
        const entries = Array.from(queue.entries()).sort((a, b) => b[1].priority - a[1].priority || a[1].enqueuedAt.getTime() - b[1].enqueuedAt.getTime());
        entries.forEach(([id, info], idx) => {
            info.position = idx + 1;
        });
        this.queues.set(queueType, queue);
        const pos = queue.get(taskId);
        return {
            taskId,
            tenantId,
            position: pos.position,
            priority: effectivePriority,
            queueType,
            estimatedWaitMs: pos.position * 3000,
            aheadCount: pos.position - 1,
        };
    }
    dequeueTask(taskId) {
        for (const [_type, queue] of this.queues) {
            if (queue.has(taskId)) {
                queue.delete(taskId);
            }
        }
    }
    getQueuePosition(taskId, tenantId) {
        const t = this.tenants.get(tenantId);
        const plan = t?.plan ?? 'basic';
        const queueType = plan === 'enterprise' ? 'dedicated' : plan === 'pro' ? 'priority' : 'standard';
        const queue = this.queues.get(queueType);
        const info = queue?.get(taskId);
        if (!info)
            return undefined;
        return {
            taskId,
            tenantId,
            position: info.position,
            priority: info.priority,
            queueType,
            estimatedWaitMs: info.position * 3000,
            aheadCount: info.position - 1,
        };
    }
    getQueue(queueType = 'standard') {
        const q = this.queues.get(queueType) ?? new Map();
        const entries = Array.from(q.entries())
            .map(([taskId, info]) => ({ taskId, ...info }))
            .sort((a, b) => a.position - b.position);
        return { queueType, entries, size: entries.length };
    }
    getPrice(plan, metric) {
        const tier = this.pricingTiers.find(t => t.plan === plan && t.metric === metric);
        return tier?.unitPrice ?? 0;
    }
    getOverageRate(plan) {
        const rates = { free: 0.1, basic: 0.06, pro: 0.04, enterprise: 0.03 };
        return rates[plan];
    }
}
exports.BillingRepository = BillingRepository;
//# sourceMappingURL=billing-repo.js.map