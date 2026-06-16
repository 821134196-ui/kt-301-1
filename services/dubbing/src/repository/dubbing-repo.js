"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DubbingRepository = void 0;
class DubbingRepository {
    profiles = new Map();
    speakerMappings = new Map();
    ttsResults = new Map();
    lipSyncResults = new Map();
    tracks = new Map();
    getProfiles(tenantId) {
        return this.profiles.get(tenantId);
    }
    saveProfiles(tenantId, profiles) {
        this.profiles.set(tenantId, profiles);
        return profiles;
    }
    setSpeakerMapping(taskId, mapping) {
        this.speakerMappings.set(taskId, mapping);
        return mapping;
    }
    getSpeakerMapping(taskId) {
        return this.speakerMappings.get(taskId);
    }
    ensureTTS(taskId) {
        if (!this.ttsResults.has(taskId)) {
            this.ttsResults.set(taskId, new Map());
        }
        return this.ttsResults.get(taskId);
    }
    saveTTS(taskId, segmentId, lang, segs) {
        const bySeg = this.ensureTTS(taskId);
        if (!bySeg.has(segmentId))
            bySeg.set(segmentId, new Map());
        bySeg.get(segmentId).set(lang, segs);
    }
    getTTS(taskId, segmentId, lang) {
        return this.ttsResults.get(taskId)?.get(segmentId)?.get(lang);
    }
    listTTSByLang(taskId, lang) {
        const bySeg = this.ttsResults.get(taskId);
        const out = [];
        if (!bySeg)
            return out;
        for (const byLang of bySeg.values()) {
            if (byLang.has(lang))
                out.push(...(byLang.get(lang)));
        }
        return out.sort((a, b) => a.startTimeMs - b.startTimeMs);
    }
    ensureLipSync(taskId) {
        if (!this.lipSyncResults.has(taskId)) {
            this.lipSyncResults.set(taskId, new Map());
        }
        return this.lipSyncResults.get(taskId);
    }
    saveLipSync(taskId, lang, results) {
        this.ensureLipSync(taskId).set(lang, results);
    }
    getLipSync(taskId, lang) {
        return this.lipSyncResults.get(taskId)?.get(lang);
    }
    ensureTracks(taskId) {
        if (!this.tracks.has(taskId)) {
            this.tracks.set(taskId, new Map());
        }
        return this.tracks.get(taskId);
    }
    saveTrack(taskId, track) {
        this.ensureTracks(taskId).set(track.language, track);
        return track;
    }
    getTrack(taskId, lang) {
        return this.tracks.get(taskId)?.get(lang);
    }
    listTracks(taskId) {
        return Array.from(this.ensureTracks(taskId).values());
    }
}
exports.DubbingRepository = DubbingRepository;
//# sourceMappingURL=dubbing-repo.js.map