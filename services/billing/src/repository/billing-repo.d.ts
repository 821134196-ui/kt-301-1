import type { Tenant, TenantBalance, UsageRecord, Invoice, PricingTier, TaskCostEstimate, QueuePosition, TenantQuota, BillingMetric, PricingTierPlan } from '@videoloc/common';
import type { BillingStatus } from '@videoloc/common';
export declare class BillingRepository {
    tenants: Map<string, Tenant>;
    balances: Map<string, TenantBalance>;
    quotas: Map<string, TenantQuota>;
    usageRecords: Map<string, UsageRecord[]>;
    invoices: Map<string, Invoice[]>;
    pricingTiers: PricingTier[];
    queues: Map<string, Map<string, {
        position: number;
        priority: number;
        enqueuedAt: Date;
    }>>;
    activeTasksByTenant: Map<string, Set<string>>;
    constructor();
    saveTenant(t: Tenant): Tenant;
    getTenant(id: string): Tenant | undefined;
    listTenants(): Tenant[];
    setBalance(tenantId: string, amount: number, currency: string): TenantBalance;
    getBalance(tenantId: string): TenantBalance | undefined;
    addFunds(tenantId: string, amount: number): TenantBalance | undefined;
    reserveBalance(tenantId: string, amount: number): boolean;
    releaseReserved(tenantId: string, amount: number, charge?: boolean): boolean;
    recordUsage(record: Omit<UsageRecord, 'id' | 'recordedAt'>): UsageRecord;
    getUsage(tenantId: string, filters?: {
        startDate?: Date;
        endDate?: Date;
        metric?: BillingMetric;
    }): UsageRecord[];
    getUsageSummary(tenantId: string, period?: 'day' | 'week' | 'month'): {
        tenantId: string;
        totalAmount: number;
        byMetric: Record<string, {
            quantity: number;
            amount: number;
        }>;
        recordCount: number;
        period: "day" | "week" | "month" | undefined;
    };
    estimateCost(params: {
        tenantId: string;
        taskId: string;
        estimatedMinutes: number;
        sourceLang: string;
        targetLanguages: string[];
        includeLipSync?: boolean;
        includeSubtitles?: boolean;
        segmentCount?: number;
        avgCharsPerSegment?: number;
    }): TaskCostEstimate;
    generateInvoice(tenantId: string, periodStart: Date, periodEnd: Date): Invoice;
    getInvoices(tenantId: string, status?: BillingStatus): Invoice[];
    payInvoice(tenantId: string, invoiceId: string): Invoice | undefined;
    getQuota(tenantId: string): TenantQuota | undefined;
    updateActiveTaskCount(tenantId: string, taskId: string, active: boolean): void;
    canStartTask(tenantId: string): {
        allowed: boolean;
        reason?: string;
        queueType?: string;
    };
    enqueueTask(taskId: string, tenantId: string, priority: number): QueuePosition;
    dequeueTask(taskId: string): void;
    getQueuePosition(taskId: string, tenantId: string): QueuePosition | undefined;
    getQueue(queueType?: 'standard' | 'priority' | 'dedicated'): {
        queueType: "dedicated" | "priority" | "standard";
        entries: any[];
        size: number;
    };
    getPrice(plan: PricingTierPlan, metric: BillingMetric): number;
    getOverageRate(plan: PricingTierPlan): number;
}
