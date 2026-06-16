import { Router } from 'express';
import type { Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { MediaProcessor } from '@videoloc/common';
import type { MediaSegment, SourceVideo, Speaker, SceneFrame } from '@videoloc/common';
import type { SegmentOptions, SpeakerDiarizationOptions, TranscodeOptions, AudioExtractOptions } from '@videoloc/common';
import { MediaRepository } from '../repository/media-repo';

const UploadVideoSchema = z.object({
  tenantId: z.string(),
  userId: z.string(),
});

const TranscodeSchema = z.object({
  targetFormat: z.enum(['mp4', 'mov', 'avi', 'mkv', 'webm', 'flv', 'wmv']).optional(),
  resolution: z.object({ width: z.number(), height: z.number() }).optional(),
  bitrate: z.number().optional(),
  fps: z.number().optional(),
  preset: z.enum(['ultrafast', 'fast', 'medium', 'slow']).optional(),
});

const SegmentSchema = z.object({
  strategy: z.enum(['sentence', 'scene', 'paragraph']),
  minDurationMs: z.number().optional(),
  maxDurationMs: z.number().optional(),
  silenceThresholdDb: z.number().optional(),
  minSilenceDurationMs: z.number().optional(),
  sceneChangeThreshold: z.number().optional(),
});

const DiarizeSchema = z.object({
  numSpeakers: z.number().optional(),
  maxSpeakers: z.number().optional(),
});

export function createMediaRoutes(
  processor: MediaProcessor,
  repository: MediaRepository,
  upload: multer.Multer
): Router {
  const router = Router();

  router.post('/upload', upload.single('file'), async (req: Request, res: Response) => {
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

      const video: SourceVideo = {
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
    } catch (err) {
      console.error('[media] upload error:', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.get('/videos/:videoId', (req: Request, res: Response) => {
    const video = repository.getVideo(req.params.videoId);
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }
    res.json({ video });
  });

  router.get('/videos', (req: Request, res: Response) => {
    const { tenantId } = req.query;
    if (!tenantId) {
      return res.status(400).json({ error: 'tenantId required' });
    }
    const videos = repository.listVideos(tenantId as string);
    res.json({ videos, count: videos.length });
  });

  router.post('/videos/:videoId/transcode', async (req: Request, res: Response) => {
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
      const result = await processor.transcode(
        taskId,
        video.transcodedUrl,
        parseResult.data as TranscodeOptions
      );

      video.transcodedUrl = result.transcodedUrl;
      video.format = result.format;
      video.resolution = result.resolution;
      video.fps = result.fps;
      video.bitrate = result.bitrate;
      repository.saveVideo(video);

      res.json({ result, video });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.post('/videos/:videoId/extract-audio', async (req: Request, res: Response) => {
    try {
      const video = repository.getVideo(req.params.videoId);
      if (!video) {
        return res.status(404).json({ error: 'Video not found' });
      }

      const taskId = `audio_${Date.now()}`;
      const options = req.body as AudioExtractOptions;
      const result = await processor.extractAudio(taskId, video.transcodedUrl, options);

      video.audioTrackUrl = result.audioUrl;
      video.audioFormat = result.format;
      video.audioSampleRate = result.sampleRate;
      video.audioChannels = result.channels;
      repository.saveVideo(video);

      res.json({ result, video });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.post('/videos/:videoId/segment', async (req: Request, res: Response) => {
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
      const result = await processor.segmentMedia(taskId, video, parseResult.data as SegmentOptions);

      repository.saveSegments(video.id, result.segments);

      res.json({
        segments: result.segments,
        count: result.segments.length,
        audioClipUrls: result.audioClipUrls,
        videoClipUrls: result.videoClipUrls,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.get('/videos/:videoId/segments', (req: Request, res: Response) => {
    const segments = repository.getSegments(req.params.videoId);
    if (!segments) {
      return res.status(404).json({ error: 'Segments not found, run /segment first' });
    }
    res.json({ segments, count: segments.length });
  });

  router.post('/videos/:videoId/diarize', async (req: Request, res: Response) => {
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
      const result = await processor.diarizeSpeakers(
        taskId,
        video.audioTrackUrl,
        segments,
        parseResult.data as SpeakerDiarizationOptions
      );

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
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  router.get('/videos/:videoId/speakers', (req: Request, res: Response) => {
    const speakers = repository.getSpeakers(req.params.videoId);
    if (!speakers) {
      return res.status(404).json({ error: 'Speakers not found, run /diarize first' });
    }
    res.json({ speakers });
  });

  router.post('/videos/:videoId/scene-frames', async (req: Request, res: Response) => {
    try {
      const video = repository.getVideo(req.params.videoId);
      if (!video) {
        return res.status(404).json({ error: 'Video not found' });
      }
      const { timestampsMs } = req.body as { timestampsMs: number[] };
      if (!timestampsMs || !Array.isArray(timestampsMs)) {
        return res.status(400).json({ error: 'timestampsMs array required' });
      }

      const taskId = `frames_${Date.now()}`;
      const result = await processor.extractSceneFrames(taskId, video.transcodedUrl, timestampsMs);
      res.json({ frames: result });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
    }
  });

  return router;
}
