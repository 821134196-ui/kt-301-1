"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SubtitleRepository = void 0;
class SubtitleRepository {
    tracks = new Map();
    styles = new Map();
    burnedVideos = new Map();
    saveTrack(track) {
        const existing = this.tracks.get(track.taskId) ?? [];
        const filtered = existing.filter(t => !(t.language === track.language && t.format === track.format));
        filtered.push(track);
        this.tracks.set(track.taskId, filtered);
        return track;
    }
    getTracks(taskId) {
        return this.tracks.get(taskId);
    }
    getTrack(taskId, lang, format) {
        return this.tracks.get(taskId)?.find(t => t.language === lang && t.format === format);
    }
    saveStyle(id, style) {
        this.styles.set(id, style);
        return style;
    }
    getStyle(id) {
        return this.styles.get(id);
    }
    listStyles() {
        return Array.from(this.styles.values());
    }
    setBurnedVideo(taskId, lang, url) {
        this.burnedVideos.set(`${taskId}_${lang}`, url);
    }
    getBurnedVideo(taskId, lang) {
        return this.burnedVideos.get(`${taskId}_${lang}`);
    }
}
exports.SubtitleRepository = SubtitleRepository;
//# sourceMappingURL=subtitle-repo.js.map