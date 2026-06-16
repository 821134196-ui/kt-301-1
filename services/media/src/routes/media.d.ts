import { Router } from 'express';
import multer from 'multer';
import type { MediaProcessor } from '@videoloc/common';
import type { MediaSegment, SourceVideo, Speaker } from '@videoloc/common';
export declare class MediaRepository {
    private videos;
    private segments;
    private speakers;
    saveVideo(video: SourceVideo): SourceVideo;
    getVideo(id: string): SourceVideo | undefined;
    listVideos(tenantId: string): SourceVideo[];
    saveSegments(videoId: string, segs: MediaSegment[]): MediaSegment[];
    getSegments(videoId: string): MediaSegment[] | undefined;
    saveSpeakers(videoId: string, spks: Speaker[]): Speaker[];
    getSpeakers(videoId: string): Speaker[] | undefined;
}
export declare function createMediaRoutes(processor: MediaProcessor, repository: MediaRepository, upload: multer.Multer): Router;
