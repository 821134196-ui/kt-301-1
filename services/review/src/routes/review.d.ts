import { Router } from 'express';
import type { ReviewRepository } from '../repository/review-repo';
export declare function createReviewRoutes(repository: ReviewRepository): Router;
