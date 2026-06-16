import type { TTSSpeakerProfile, DubbingTrack, TTSAudioSegment, LipSyncSegmentResult, LanguageCode } from '@videoloc/common';
export declare class DubbingRepository {
    profiles: Map<string, TTSSpeakerProfile[]>;
    speakerMappings: Map<string, Record<string, string>>;
    ttsResults: Map<string, Map<string, Map<LanguageCode, TTSAudioSegment[]>>>;
    lipSyncResults: Map<string, Map<LanguageCode, LipSyncSegmentResult[]>>;
    tracks: Map<string, Map<LanguageCode, DubbingTrack>>;
    getProfiles(tenantId: string): TTSSpeakerProfile[] | undefined;
    saveProfiles(tenantId: string, profiles: TTSSpeakerProfile[]): TTSSpeakerProfile[];
    setSpeakerMapping(taskId: string, mapping: Record<string, string>): Record<string, string>;
    getSpeakerMapping(taskId: string): Record<string, string> | undefined;
    private ensureTTS;
    saveTTS(taskId: string, segmentId: string, lang: LanguageCode, segs: TTSAudioSegment[]): void;
    getTTS(taskId: string, segmentId: string, lang: LanguageCode): TTSAudioSegment[] | undefined;
    listTTSByLang(taskId: string, lang: LanguageCode): TTSAudioSegment[];
    private ensureLipSync;
    saveLipSync(taskId: string, lang: LanguageCode, results: LipSyncSegmentResult[]): void;
    getLipSync(taskId: string, lang: LanguageCode): LipSyncSegmentResult[] | undefined;
    private ensureTracks;
    saveTrack(taskId: string, track: DubbingTrack): DubbingTrack;
    getTrack(taskId: string, lang: LanguageCode): DubbingTrack | undefined;
    listTracks(taskId: string): DubbingTrack[];
}
