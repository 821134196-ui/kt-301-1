"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MediaRepository = void 0;
exports.createMediaRoutes = createMediaRoutes;
const express_1 = require("express");
const zod_1 = require("zod");
class MediaRepository {
    videos = new Map();
    segments = new Map();
    speakers = new Map();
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
    saveSegments(videoId, segs) {
        this.segments.set(videoId, segs);
        return segs;
    }
    getSegments(videoId) {
        return this.segments.get(videoId);
    }
    saveSpeakers(videoId, spks) {
        this.speakers.set(videoId, spks);
        return spks;
    }
    getSpeakers(videoId) {
        return this.speakers.get(videoId);
    }
}
exports.MediaRepository = MediaRepository;
const UploadVideoSchema = zod_1.z.object({
    tenantId: zod_1.z.string(),
    userId: zod_1.z.string(),
});
const TranscodeSchema = zod_1.z.object({
    targetFormat: zod_1.z.enum(['mp4', 'mov', 'avi', 'mkv', 'webm', 'flv', 'wmv']).optional(),
    resolution: zod_1.z.object({ width: zod_1.z.number(), height: zod_1.z.number() }).optional(),
    bitrate: zod_1.z.number().optional(),
    fps: zod_1.z.number().optional(),
    preset: zod_1.z.enum(['ultrafast', 'fast', 'medium', 'slow']).optional(),
});
const SegmentSchema = zod_1.z.object({
    strategy: zod_1.z.enum(['sentence', 'scene', 'paragraph']),
    minDurationMs: zod_1.z.number().optional(),
    maxDurationMs: zod_1.z.number().optional(),
    silenceThresholdDb: zod_1.z.number().optional(),
    minSilenceDurationMs: zod_1.z.number().optional(),
    sceneChangeThreshold: zod_1.z.number().optional(),
});
const DiarizeSchema = zod_1.z.object({
    numSpeakers: zod_1.z.number().optional(),
    maxSpeakers: zod_1.z.number().optional(),
});
function createMediaRoutes(processor, repository, upload) {
    const router = (0, express_1.Router)();
    router.post('/upload', upload.single('file'), async (req, res) => {
        try {
            const parseResult = UploadVideoSchema.safeParse(req.body);
            if (!parseResult.success) {
                return res.status(400).json({ error: parseResult.error.errors });
            }
            if (!req.file) {
                return res.status(400).json({ error: 'No file uploaded' });
            }
            const { tenantId, userId } = parseResult.data;
            const taskId = `task_${Date.now()}`;
            const uploadResult = await processor.upload(taskId, {
                name: req.file.originalname,
                data: req.file.buffer,
                size: req.file.size,
            });
            const info = await processor.getVideoInfo(taskId, uploadResult.originalUrl);
            const transcodeResult = await processor.transcode(taskId, uploadResult.originalUrl, {});
            const audioResult = await processor.extractAudio(taskId, transcodeResult.transcodedUrl, {});
            const video = {
                id: uploadResult.fileId,
                tenantId,
                userId,
                fileName: req.file.originalname,
                originalUrl: uploadResult.originalUrl,
                transcodedUrl: transcodeResult.transcodedUrl,
                format: info.format,
                durationMs: info.durationMs,
                resolution: info.resolution,
                fps: info.fps,
                bitrate: info.bitrate,
                audioCodec: info.audioCodec,
                videoCodec: info.videoCodec,
                audioTrackUrl: audioResult.audioUrl,
                audioFormat: audioResult.format,
                audioSampleRate: audioResult.sampleRate,
                audioChannels: audioResult.channels,
                sizeBytes: info.sizeBytes,
                createdAt: new Date(),
                metadata: {},
            };
            repository.saveVideo(video);
            res.json({
                video,
                audioTrack: audioResult,
                info,
            });
        }
        catch (err) {
            console.error('[media] upload error:', err);
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.get('/videos/:videoId', (req, res) => {
        const video = repository.getVideo(req.params.videoId);
        if (!video) {
            return res.status(404).json({ error: 'Video not found' });
        }
        res.json({ video });
    });
    router.get('/videos', (req, res) => {
        const { tenantId } = req.query;
        if (!tenantId) {
            return res.status(400).json({ error: 'tenantId required' });
        }
        const videos = repository.listVideos(tenantId);
        res.json({ videos, count: videos.length });
    });
    router.post('/videos/:videoId/transcode', async (req, res) => {
        try {
            const video = repository.getVideo(req.params.videoId);
            if (!video) {
                return res.status(404).json({ error: 'Video not found' });
            }
            const parseResult = TranscodeSchema.safeParse(req.body);
            if (!parseResult.success) {
                return res.status(400).json({ error: parseResult.error.errors });
            }
            const taskId = `transcode_${Date.now()}`;
            const result = await processor.transcode(taskId, video.transcodedUrl, parseResult.data);
            video.transcodedUrl = result.transcodedUrl;
            video.format = result.format;
            video.resolution = result.resolution;
            video.fps = result.fps;
            video.bitrate = result.bitrate;
            repository.saveVideo(video);
            res.json({ result, video });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.post('/videos/:videoId/extract-audio', async (req, res) => {
        try {
            const video = repository.getVideo(req.params.videoId);
            if (!video) {
                return res.status(404).json({ error: 'Video not found' });
            }
            const taskId = `audio_${Date.now()}`;
            const options = req.body;
            const result = await processor.extractAudio(taskId, video.transcodedUrl, options);
            video.audioTrackUrl = result.audioUrl;
            video.audioFormat = result.format;
            video.audioSampleRate = result.sampleRate;
            video.audioChannels = result.channels;
            repository.saveVideo(video);
            res.json({ result, video });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.post('/videos/:videoId/segment', async (req, res) => {
        try {
            const video = repository.getVideo(req.params.videoId);
            if (!video) {
                return res.status(404).json({ error: 'Video not found' });
            }
            const parseResult = SegmentSchema.safeParse(req.body);
            if (!parseResult.success) {
                return res.status(400).json({ error: parseResult.error.errors });
            }
            const taskId = `segment_${Date.now()}`;
            const result = await processor.segmentMedia(taskId, video, parseResult.data);
            repository.saveSegments(video.id, result.segments);
            res.json({
                segments: result.segments,
                count: result.segments.length,
                audioClipUrls: result.audioClipUrls,
                videoClipUrls: result.videoClipUrls,
            });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.get('/videos/:videoId/segments', (req, res) => {
        const segments = repository.getSegments(req.params.videoId);
        if (!segments) {
            return res.status(404).json({ error: 'Segments not found, run /segment first' });
        }
        res.json({ segments, count: segments.length });
    });
    router.post('/videos/:videoId/diarize', async (req, res) => {
        try {
            const video = repository.getVideo(req.params.videoId);
            if (!video) {
                return res.status(404).json({ error: 'Video not found' });
            }
            const segments = repository.getSegments(video.id);
            if (!segments) {
                return res.status(400).json({ error: 'Segments not found, run /segment first' });
            }
            const parseResult = DiarizeSchema.safeParse(req.body);
            if (!parseResult.success) {
                return res.status(400).json({ error: parseResult.error.errors });
            }
            const taskId = `diarize_${Date.now()}`;
            const result = await processor.diarizeSpeakers(taskId, video.audioTrackUrl, segments, parseResult.data);
            repository.saveSpeakers(video.id, result.speakers);
            for (const seg of segments) {
                if (result.segmentAssignments[seg.id]) {
                    seg.speakerId = result.segmentAssignments[seg.id];
                }
            }
            repository.saveSegments(video.id, segments);
            res.json({
                speakers: result.speakers,
                segmentAssignments: result.segmentAssignments,
            });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.get('/videos/:videoId/speakers', (req, res) => {
        const speakers = repository.getSpeakers(req.params.videoId);
        if (!speakers) {
            return res.status(404).json({ error: 'Speakers not found, run /diarize first' });
        }
        res.json({ speakers });
    });
    router.post('/videos/:videoId/scene-frames', async (req, res) => {
        try {
            const video = repository.getVideo(req.params.videoId);
            if (!video) {
                return res.status(404).json({ error: 'Video not found' });
            }
            const { timestampsMs } = req.body;
            if (!timestampsMs || !Array.isArray(timestampsMs)) {
                return res.status(400).json({ error: 'timestampsMs array required' });
            }
            const taskId = `frames_${Date.now()}`;
            const result = await processor.extractSceneFrames(taskId, video.transcodedUrl, timestampsMs);
            res.json({ frames: result });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    return router;
}
//# sourceMappingURL=media.js.map