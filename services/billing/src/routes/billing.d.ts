import { Router } from 'express';
import type { BillingRepository } from '../repository/billing-repo';
export declare function createBillingRoutes(repository: BillingRepository): Router;
