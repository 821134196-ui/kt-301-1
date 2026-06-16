import type { LanguageCode } from './domain';
export type BillingMetric = 'source_video_minutes' | 'asr_minutes' | 'translation_characters' | 'tts_characters' | 'tts_minutes' | 'lip_sync_minutes' | 'subtitle_minutes' | 'storage_gb_day';
export type BillingStatus = 'pending' | 'invoiced' | 'paid' | 'refunded' | 'written_off';
export interface PricingTier {
    id: string;
    name: string;
    plan: 'free' | 'basic' | 'pro' | 'enterprise';
    metric: BillingMetric;
    unitPrice: number;
    currency: string;
    minUnits?: number;
    maxUnits?: number;
    bulkDiscount?: {
        threshold: number;
        discountPercent: number;
    }[];
    effectiveFrom: Date;
    effectiveTo?: Date;
}
export interface TenantBalance {
    tenantId: string;
    currency: string;
    availableBalance: number;
    reservedBalance: number;
    lastTopUpAt?: Date;
    updatedAt: Date;
}
export interface UsageRecord {
    id: string;
    tenantId: string;
    taskId: string;
    metric: BillingMetric;
    quantity: number;
    unit: string;
    unitPrice: number;
    totalAmount: number;
    currency: string;
    language?: LanguageCode;
    nodeId?: string;
    providerId?: string;
    description: string;
    recordedAt: Date;
}
export interface Invoice {
    id: string;
    tenantId: string;
    invoiceNumber: string;
    periodStart: Date;
    periodEnd: Date;
    status: BillingStatus;
    currency: string;
    subtotal: number;
    taxAmount: number;
    totalAmount: number;
    paidAmount: number;
    lineItems: InvoiceLineItem[];
    createdAt: Date;
    dueAt: Date;
    paidAt?: Date;
}
export interface InvoiceLineItem {
    id: string;
    invoiceId: string;
    metric: BillingMetric;
    description: string;
    quantity: number;
    unitPrice: number;
    totalAmount: number;
    usageRecordIds: string[];
}
export interface TaskCostEstimate {
    taskId: string;
    estimatedMinutes: number;
    targetLanguages: number;
    lineItems: Array<{
        metric: BillingMetric;
        estimatedQuantity: number;
        unitPrice: number;
        estimatedAmount: number;
        description: string;
    }>;
    totalEstimatedAmount: number;
    currency: string;
    confidence: 'low' | 'medium' | 'high';
}
export interface QueuePosition {
    taskId: string;
    tenantId: string;
    position: number;
    priority: number;
    queueType: 'standard' | 'priority' | 'dedicated';
    estimatedWaitMs: number;
    aheadCount: number;
}
export interface TenantQuota {
    tenantId: string;
    plan: 'free' | 'basic' | 'pro' | 'enterprise';
    minutesPerMonth: number;
    usedMinutesThisMonth: number;
    remainingMinutes: number;
    concurrentTasksLimit: number;
    activeTasks: number;
    overageEnabled: boolean;
    overageRatePerMinute: number;
    resetDate: Date;
}
