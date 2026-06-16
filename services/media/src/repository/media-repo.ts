import type { SourceVideo, MediaSegment, Speaker, SceneFrame } from '@videoloc/common';

export class MediaRepository {
  videos: Map<string, SourceVideo> = new Map();
  segments: Map<string, MediaSegment[]> = new Map();
  speakers: Map<string, Speaker[]> = new Map();
  sceneFrames: Map<string, SceneFrame[]> = new Map();

  saveVideo(video: SourceVideo): SourceVideo {
    this.videos.set(video.id, video);
    return video;
  }
  getVideo(id: string): SourceVideo | undefined {
    return this.videos.get(id);
  }
  listVideos(tenantId: string): SourceVideo[] {
    return Array.from(this.videos.values()).filter(v => v.tenantId === tenantId);
  }

  saveSegments(videoId: string, segments: MediaSegment[]): MediaSegment[] {
    this.segments.set(videoId, segments);
    return segments;
  }
  getSegments(videoId: string): MediaSegment[] | undefined {
    return this.segments.get(videoId);
  }

  saveSpeakers(videoId: string, speakers: Speaker[]): Speaker[] {
    this.speakers.set(videoId, speakers);
    return speakers;
  }
  getSpeakers(videoId: string): Speaker[] | undefined {
    return this.speakers.get(videoId);
  }

  saveSceneFrames(videoId: string, frames: SceneFrame[]): SceneFrame[] {
    this.sceneFrames.set(videoId, frames);
    return frames;
  }
  getSceneFrames(videoId: string): SceneFrame[] | undefined {
    return this.sceneFrames.get(videoId);
  }
}
