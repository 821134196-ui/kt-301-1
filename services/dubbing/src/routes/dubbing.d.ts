import { Router } from 'express';
import type { TTSProvider, LipSyncProvider, TimelineAligner, TTSAudioSegment, LanguageCode, DubbingTrack, TTSSpeakerProfile } from '@videoloc/common';
export declare class DubbingRepository {
    ttsSegments: Map<string, TTSAudioSegment[]>;
    lipSyncResults: Map<string, Map<string, any>>;
    dubbingTracks: Map<string, DubbingTrack[]>;
    voiceMappings: Map<string, Record<string, Partial<Record<LanguageCode, string>>>>;
    speakerProfiles: Map<string, TTSSpeakerProfile[]>;
    saveTTS(taskId: string, segments: TTSAudioSegment[]): TTSAudioSegment[];
    getTTS(taskId: string): TTSAudioSegment[] | undefined;
    getTTSByLanguage(taskId: string, lang: LanguageCode): TTSAudioSegment[];
    saveLipSync(taskId: string, lang: LanguageCode, results: any[]): any[];
    getLipSync(taskId: string, lang?: LanguageCode): any;
    saveTrack(track: DubbingTrack): DubbingTrack;
    getTracks(taskId: string): DubbingTrack[] | undefined;
    getTrack(taskId: string, lang: LanguageCode): DubbingTrack | undefined;
    setVoiceMapping(taskId: string, mapping: Record<string, Partial<Record<LanguageCode, string>>>): void;
    getVoiceMapping(taskId: string): Record<string, Partial<Record<LanguageCode, string>>> | undefined;
    setSpeakerProfiles(taskId: string, profiles: TTSSpeakerProfile[]): void;
    getSpeakerProfiles(taskId: string): TTSSpeakerProfile[] | undefined;
}
export declare function createDubbingRoutes(ttsProvider: TTSProvider, lipSyncProvider: LipSyncProvider, timelineAligner: TimelineAligner, repository: DubbingRepository): Router;
