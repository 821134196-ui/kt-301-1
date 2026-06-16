"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReviewRepository = void 0;
class ReviewRepository {
    reviews = new Map();
    sessions = new Map();
    reworks = new Map();
    timelines = new Map();
    saveReview(review) {
        this.reviews.set(review.id, review);
        return review;
    }
    getReview(id) {
        return this.reviews.get(id);
    }
    getReviewsByTask(taskId) {
        return Array.from(this.reviews.values()).filter(r => r.taskId === taskId);
    }
    getReviewsBySegment(taskId, segmentId) {
        return this.getReviewsByTask(taskId).filter(r => r.segmentId === segmentId);
    }
    getReviewsByStage(taskId, stage) {
        return this.getReviewsByTask(taskId).filter(r => r.stage === stage);
    }
    saveSession(session) {
        const arr = this.sessions.get(session.taskId) ?? [];
        const existingIdx = arr.findIndex(s => s.id === session.id);
        if (existingIdx >= 0) {
            arr[existingIdx] = session;
        }
        else {
            arr.push(session);
        }
        this.sessions.set(session.taskId, arr);
        return session;
    }
    getSessions(taskId) {
        return this.sessions.get(taskId) ?? [];
    }
    getActiveSession(taskId) {
        return this.getSessions(taskId).find(s => s.status === 'in_progress');
    }
    saveRework(rework) {
        const arr = this.reworks.get(rework.taskId) ?? [];
        arr.push(rework);
        this.reworks.set(rework.taskId, arr);
        return rework;
    }
    getReworks(taskId) {
        return this.reworks.get(taskId) ?? [];
    }
    updateRework(taskId, reworkId, updates) {
        const arr = this.reworks.get(taskId);
        if (!arr)
            return undefined;
        const idx = arr.findIndex(r => r.id === reworkId);
        if (idx < 0)
            return undefined;
        arr[idx] = { ...arr[idx], ...updates, lastActivityAt: new Date() };
        return arr[idx];
    }
    saveTimeline(tl) {
        this.timelines.set(tl.id, tl);
        return tl;
    }
    getTimeline(id) {
        return this.timelines.get(id);
    }
}
exports.ReviewRepository = ReviewRepository;
//# sourceMappingURL=review-repo.js.map