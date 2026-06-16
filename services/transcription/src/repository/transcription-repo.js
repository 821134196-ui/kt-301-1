"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TranscriptionRepository = void 0;
class TranscriptionRepository {
    asrResults = new Map();
    translations = new Map();
    glossaries = new Map();
    terms = new Map();
    reviews = new Map();
    saveASR(entry) {
        this.asrResults.set(entry.segmentId, entry);
        return entry;
    }
    getASR(segmentId) {
        return this.asrResults.get(segmentId);
    }
    listASRByVideo(videoId) {
        return Array.from(this.asrResults.values()).filter(a => a.videoId === videoId);
    }
    saveTranslation(result) {
        const key = `${result.segmentId}_${result.targetLanguage}`;
        const existing = this.translations.get(key) ?? [];
        existing.push(result);
        this.translations.set(key, existing);
        return result;
    }
    saveTranslationsBatch(results) {
        for (const r of results)
            this.saveTranslation(r);
        return results;
    }
    getTranslation(segmentId, targetLang) {
        const list = this.translations.get(`${segmentId}_${targetLang}`);
        return list?.[list.length - 1];
    }
    listTranslationsByLang(videoId, targetLang) {
        const out = [];
        for (const list of this.translations.values()) {
            for (const r of list) {
                if (r.videoId === videoId && r.targetLanguage === targetLang)
                    out.push(r);
            }
        }
        return out.sort((a, b) => a.startTimeMs - b.startTimeMs);
    }
    saveGlossary(g) {
        this.glossaries.set(g.id, g);
        this.terms.set(g.id, g.terms);
        return g;
    }
    getGlossary(id) {
        const g = this.glossaries.get(id);
        if (g)
            g.terms = this.terms.get(id) ?? [];
        return g;
    }
    listGlossaries(tenantId) {
        return Array.from(this.glossaries.values()).filter(g => g.tenantId === tenantId);
    }
    deleteGlossary(id) {
        this.glossaries.delete(id);
        this.terms.delete(id);
        return true;
    }
    addTerm(glossaryId, term) {
        const list = this.terms.get(glossaryId);
        if (!list)
            return null;
        list.push(term);
        return term;
    }
    removeTerm(glossaryId, termId) {
        const list = this.terms.get(glossaryId);
        if (!list)
            return false;
        const idx = list.findIndex(t => t.id === termId);
        if (idx < 0)
            return false;
        list.splice(idx, 1);
        return true;
    }
    saveReview(r) {
        const existing = this.reviews.get(r.segmentId) ?? [];
        existing.push(r);
        this.reviews.set(r.segmentId, existing);
        return r;
    }
    getReviews(segmentId) {
        return this.reviews.get(segmentId) ?? [];
    }
    getReviewProgress(videoId) {
        const asrs = this.listASRByVideo(videoId);
        const total = asrs.length;
        let reviewed = 0;
        for (const a of asrs) {
            if (a.reviewed)
                reviewed++;
            const revs = this.getReviews(a.segmentId);
            if (revs.some(r => r.status === 'approved'))
                reviewed++;
        }
        return { total, reviewed };
    }
}
exports.TranscriptionRepository = TranscriptionRepository;
//# sourceMappingURL=transcription-repo.js.map