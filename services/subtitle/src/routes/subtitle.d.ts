import { Router } from 'express';
import type { SubtitleTrack, SubtitleStyle, SubtitleFormat, LanguageCode } from '@videoloc/common';
export declare class SubtitleRepository {
    tracks: Map<string, SubtitleTrack[]>;
    styles: Map<string, SubtitleStyle>;
    burnedVideos: Map<string, string>;
    saveTrack(track: SubtitleTrack): SubtitleTrack;
    getTracks(taskId: string): SubtitleTrack[] | undefined;
    getTrack(taskId: string, lang: LanguageCode, format: SubtitleFormat): SubtitleTrack | undefined;
    saveStyle(id: string, style: SubtitleStyle): SubtitleStyle;
    getStyle(id: string): SubtitleStyle | undefined;
    listStyles(): SubtitleStyle[];
    setBurnedVideo(taskId: string, lang: LanguageCode, url: string): void;
    getBurnedVideo(taskId: string, lang: LanguageCode): string | undefined;
}
export declare function createSubtitleRoutes(repository: SubtitleRepository): Router;
