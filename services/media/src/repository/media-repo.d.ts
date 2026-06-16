import type { SourceVideo, MediaSegment, Speaker, SceneFrame } from '@videoloc/common';
export declare class MediaRepository {
    videos: Map<string, SourceVideo>;
    segments: Map<string, MediaSegment[]>;
    speakers: Map<string, Speaker[]>;
    sceneFrames: Map<string, SceneFrame[]>;
    saveVideo(video: SourceVideo): SourceVideo;
    getVideo(id: string): SourceVideo | undefined;
    listVideos(tenantId: string): SourceVideo[];
    saveSegments(videoId: string, segments: MediaSegment[]): MediaSegment[];
    getSegments(videoId: string): MediaSegment[] | undefined;
    saveSpeakers(videoId: string, speakers: Speaker[]): Speaker[];
    getSpeakers(videoId: string): Speaker[] | undefined;
    saveSceneFrames(videoId: string, frames: SceneFrame[]): SceneFrame[];
    getSceneFrames(videoId: string): SceneFrame[] | undefined;
}
