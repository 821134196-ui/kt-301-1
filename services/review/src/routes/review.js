"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createReviewRoutes = createReviewRoutes;
const express_1 = require("express");
const zod_1 = require("zod");
const uuid_1 = require("uuid");
const CreateReviewSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    segmentId: zod_1.z.string(),
    stage: zod_1.z.enum(['asr', 'translation', 'tts', 'lip_sync', 'final']),
    language: zod_1.z.string().optional(),
    reviewedBy: zod_1.z.string(),
    status: zod_1.z.enum(['approved', 'rejected', 'adjusted']),
    comments: zod_1.z.string().optional(),
    asr: zod_1.z.object({
        originalText: zod_1.z.string(),
        correctedText: zod_1.z.string().optional(),
        confidence: zod_1.z.number(),
        timingAdjustment: zod_1.z.object({ startTimeMs: zod_1.z.number().optional(), endTimeMs: zod_1.z.number().optional() }).optional(),
    }).optional(),
    translation: zod_1.z.object({
        originalText: zod_1.z.string(),
        sourceLang: zod_1.z.string(),
        targetLang: zod_1.z.string(),
        correctedText: zod_1.z.string().optional(),
        alternatives: zod_1.z.array(zod_1.z.string()).optional(),
    }).optional(),
    tts: zod_1.z.object({
        voiceId: zod_1.z.string().optional(),
        originalSpeed: zod_1.z.number(),
        adjustedSpeed: zod_1.z.number().optional(),
        originalPitch: zod_1.z.number(),
        adjustedPitch: zod_1.z.number().optional(),
        emotion: zod_1.z.string().optional(),
        reSynthesizeRequired: zod_1.z.boolean(),
    }).optional(),
    lipSync: zod_1.z.object({
        originalQuality: zod_1.z.number(),
        requiresRedo: zod_1.z.boolean(),
    }).optional(),
});
const CreateSessionSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    stage: zod_1.z.enum(['asr', 'translation', 'tts', 'lip_sync', 'final']),
    reviewerId: zod_1.z.string(),
    totalSegments: zod_1.z.number(),
});
const CreateReworkSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    requestedBy: zod_1.z.string(),
    stages: zod_1.z.array(zod_1.z.enum(['asr', 'translation', 'tts', 'lip_sync', 'final'])),
    segmentIds: zod_1.z.array(zod_1.z.string()),
    language: zod_1.z.string().optional(),
    reason: zod_1.z.string(),
    priority: zod_1.z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
});
function createReviewRoutes(repository) {
    const router = (0, express_1.Router)();
    router.post('/sessions', (req, res) => {
        const parseResult = CreateSessionSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const { taskId, stage, reviewerId, totalSegments } = parseResult.data;
        const existingActive = repository.getActiveSession(taskId);
        if (existingActive) {
            existingActive.status = 'abandoned';
            repository.saveSession(existingActive);
        }
        const session = {
            id: `session_${(0, uuid_1.v4)().slice(0, 8)}`,
            taskId,
            stage,
            reviewerId,
            startedAt: new Date(),
            lastActivityAt: new Date(),
            status: 'in_progress',
            reviewedSegmentIds: [],
            totalSegments,
            progressPercent: 0,
        };
        repository.saveSession(session);
        res.status(201).json({ session });
    });
    router.get('/sessions/:taskId', (req, res) => {
        const sessions = repository.getSessions(req.params.taskId);
        const active = repository.getActiveSession(req.params.taskId);
        res.json({ sessions, active, count: sessions.length });
    });
    router.post('/sessions/:taskId/complete', (req, res) => {
        const active = repository.getActiveSession(req.params.taskId);
        if (!active)
            return res.status(404).json({ error: 'No active session' });
        active.status = 'completed';
        active.completedAt = new Date();
        active.progressPercent = 100;
        repository.saveSession(active);
        res.json({ session: active, reviewedCount: active.reviewedSegmentIds.length });
    });
    router.post('/reviews', (req, res) => {
        const parseResult = CreateReviewSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const review = {
            id: `review_${(0, uuid_1.v4)().slice(0, 8)}`,
            ...parseResult.data,
            reviewedAt: new Date(),
            flags: {
                requiresReProcessing: parseResult.data.status === 'rejected' || parseResult.data.status === 'adjusted',
                reprocessStages: parseResult.data.status === 'rejected' ? [parseResult.data.stage] : [],
            },
        };
        repository.saveReview(review);
        const active = repository.getActiveSession(review.taskId);
        if (active && active.stage === review.stage) {
            if (!active.reviewedSegmentIds.includes(review.segmentId)) {
                active.reviewedSegmentIds.push(review.segmentId);
            }
            active.progressPercent = Math.round((active.reviewedSegmentIds.length / Math.max(1, active.totalSegments)) * 100);
            active.lastActivityAt = new Date();
            repository.saveSession(active);
        }
        res.status(201).json({
            review,
            sessionProgress: active?.progressPercent,
        });
    });
    router.get('/reviews/:taskId', (req, res) => {
        const { taskId } = req.params;
        const { stage, segmentId, status } = req.query;
        let reviews = repository.getReviewsByTask(taskId);
        if (stage)
            reviews = reviews.filter(r => r.stage === stage);
        if (segmentId)
            reviews = reviews.filter(r => r.segmentId === segmentId);
        if (status)
            reviews = reviews.filter(r => r.status === status);
        const summary = {
            total: reviews.length,
            byStatus: reviews.reduce((acc, r) => {
                acc[r.status] = (acc[r.status] ?? 0) + 1;
                return acc;
            }, {}),
            byStage: reviews.reduce((acc, r) => {
                if (!acc[r.stage])
                    acc[r.stage] = { approved: 0, rejected: 0, adjusted: 0, total: 0 };
                acc[r.stage][r.status]++;
                acc[r.stage].total++;
                return acc;
            }, {}),
        };
        res.json({ reviews, summary, count: reviews.length });
    });
    router.get('/reviews/:taskId/summary', (req, res) => {
        const all = repository.getReviewsByTask(req.params.taskId);
        const segmentsWithIssues = new Set(all
            .filter(r => r.status !== 'approved')
            .map(r => r.segmentId));
        const byLanguage = {};
        for (const r of all) {
            if (!r.language)
                continue;
            if (!byLanguage[r.language])
                byLanguage[r.language] = { total: 0, issues: 0 };
            byLanguage[r.language].total++;
            if (r.status !== 'approved')
                byLanguage[r.language].issues++;
        }
        res.json({
            taskId: req.params.taskId,
            totalReviews: all.length,
            approved: all.filter(r => r.status === 'approved').length,
            adjusted: all.filter(r => r.status === 'adjusted').length,
            rejected: all.filter(r => r.status === 'rejected').length,
            segmentsWithIssues: segmentsWithIssues.size,
            segmentsReviewed: new Set(all.map(r => r.segmentId)).size,
            byLanguage,
        });
    });
    router.post('/segments/:taskId/:segmentId/play', (req, res) => {
        const { taskId, segmentId } = req.params;
        const { language, type = 'tts', range } = req.body;
        res.json({
            taskId,
            segmentId,
            type,
            language,
            audioUrl: `stub://playback/${taskId}/${segmentId}/${type}_${language ?? 'source'}.mp3`,
            videoUrl: type === 'synced' ? `stub://playback/${taskId}/${segmentId}/synced_${language}.mp4` : undefined,
            range,
            waveform: Array.from({ length: 50 }, () => Math.random() * 0.8 + 0.1),
        });
    });
    router.post('/segments/:taskId/:segmentId/audio-preview', async (req, res) => {
        const { taskId, segmentId } = req.params;
        const { text, language, voiceId, speed, pitch, emotion } = req.body;
        res.json({
            taskId,
            segmentId,
            text,
            language,
            previewAudioUrl: `stub://preview/${taskId}/${segmentId}/${Date.now()}.mp3`,
            estimatedDuration: Math.round(text.length * (language.startsWith('zh') ? 180 : 80) / (speed ?? 1)),
            parameters: { voiceId, speed, pitch, emotion },
        });
    });
    router.post('/reworks', (req, res) => {
        const parseResult = CreateReworkSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const rework = {
            id: `rework_${(0, uuid_1.v4)().slice(0, 8)}`,
            ...parseResult.data,
            createdAt: new Date(),
            status: 'pending',
        };
        repository.saveRework(rework);
        res.status(201).json({ rework });
    });
    router.get('/reworks/:taskId', (req, res) => {
        const reworks = repository.getReworks(req.params.taskId);
        const summary = {
            total: reworks.length,
            byStatus: reworks.reduce((acc, r) => {
                acc[r.status] = (acc[r.status] ?? 0) + 1;
                return acc;
            }, {}),
            byPriority: reworks.reduce((acc, r) => {
                acc[r.priority] = (acc[r.priority] ?? 0) + 1;
                return acc;
            }, {}),
            pendingSegments: new Set(reworks.filter(r => r.status !== 'completed').flatMap(r => r.segmentIds)).size,
        };
        res.json({ reworks, summary, count: reworks.length });
    });
    router.post('/reworks/:taskId/:reworkId/complete', (req, res) => {
        const { taskId, reworkId } = req.params;
        const { assignedWorker, notes } = req.body;
        const result = repository.updateRework(taskId, reworkId, {
            status: 'completed',
            assignedWorker,
            completedAt: new Date(),
        });
        if (!result)
            return res.status(404).json({ error: 'Rework not found' });
        res.json({ rework: result, notes });
    });
    router.get('/timeline/:taskId/review-ready', (req, res) => {
        const { taskId } = req.params;
        const reviews = repository.getReviewsByTask(taskId);
        const reworks = repository.getReworks(taskId);
        const pendingReworks = reworks.filter(r => r.status !== 'completed').length;
        const rejectedSegments = new Set(reviews.filter(r => r.status === 'rejected').map(r => r.segmentId));
        const readyForFinal = pendingReworks === 0 && rejectedSegments.size === 0;
        res.json({
            taskId,
            readyForFinal,
            pendingReworks,
            rejectedSegmentsCount: rejectedSegments.size,
            totalReviews: reviews.length,
            approvedRatio: reviews.length > 0
                ? reviews.filter(r => r.status === 'approved').length / reviews.length
                : 0,
            flags: {
                asrIssues: reviews.some(r => r.stage === 'asr' && r.status !== 'approved'),
                translationIssues: reviews.some(r => r.stage === 'translation' && r.status !== 'approved'),
                ttsIssues: reviews.some(r => r.stage === 'tts' && r.status !== 'approved'),
                lipSyncIssues: reviews.some(r => r.stage === 'lip_sync' && r.status !== 'approved'),
            },
        });
    });
    router.post('/segments/:taskId/batch-review', (req, res) => {
        const { taskId, reviewedBy, decisions, stage } = req.body;
        const created = [];
        for (const d of decisions) {
            const review = {
                id: `review_${(0, uuid_1.v4)().slice(0, 6)}`,
                taskId,
                segmentId: d.segmentId,
                stage,
                language: d.language,
                reviewedBy,
                reviewedAt: new Date(),
                status: d.status,
                comments: d.comments,
                flags: {
                    requiresReProcessing: d.status !== 'approved',
                    reprocessStages: d.status === 'rejected' ? [stage] : [],
                },
            };
            created.push(repository.saveReview(review));
        }
        res.json({
            taskId,
            stage,
            reviewedCount: created.length,
            approved: created.filter(r => r.status === 'approved').length,
            adjusted: created.filter(r => r.status === 'adjusted').length,
            rejected: created.filter(r => r.status === 'rejected').length,
        });
    });
    return router;
}
//# sourceMappingURL=review.js.map