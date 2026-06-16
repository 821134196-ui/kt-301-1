"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MediaRepository = void 0;
class MediaRepository {
    videos = new Map();
    segments = new Map();
    speakers = new Map();
    sceneFrames = new Map();
    saveVideo(video) {
        this.videos.set(video.id, video);
        return video;
    }
    getVideo(id) {
        return this.videos.get(id);
    }
    listVideos(tenantId) {
        return Array.from(this.videos.values()).filter(v => v.tenantId === tenantId);
    }
    saveSegments(videoId, segments) {
        this.segments.set(videoId, segments);
        return segments;
    }
    getSegments(videoId) {
        return this.segments.get(videoId);
    }
    saveSpeakers(videoId, speakers) {
        this.speakers.set(videoId, speakers);
        return speakers;
    }
    getSpeakers(videoId) {
        return this.speakers.get(videoId);
    }
    saveSceneFrames(videoId, frames) {
        this.sceneFrames.set(videoId, frames);
        return frames;
    }
    getSceneFrames(videoId) {
        return this.sceneFrames.get(videoId);
    }
}
exports.MediaRepository = MediaRepository;
//# sourceMappingURL=media-repo.js.map