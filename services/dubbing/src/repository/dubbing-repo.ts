import type {
  TTSAudioSegment,
  LanguageCode,
  DubbingTrack,
  TTSSpeakerProfile,
  LipSyncSegmentResult,
} from '@videoloc/common';

export class DubbingRepository {
  ttsSegments: Map<string, TTSAudioSegment[]> = new Map();
  lipSyncResults: Map<string, Map<string, LipSyncSegmentResult[]>> = new Map();
  dubbingTracks: Map<string, DubbingTrack[]> = new Map();
  voiceMappings: Map<string, Record<string, Partial<Record<LanguageCode, string>>>> = new Map();
  speakerProfiles: Map<string, TTSSpeakerProfile[]> = new Map();

  saveTTS(taskId: string, segments: TTSAudioSegment[]): TTSAudioSegment[] {
    const existing = this.ttsSegments.get(taskId) ?? [];
    const byKey = new Map(existing.map(s => [`${s.segmentId}_${s.language}`, s]));
    for (const s of segments) {
      byKey.set(`${s.segmentId}_${s.language}`, s);
    }
    const merged = Array.from(byKey.values());
    this.ttsSegments.set(taskId, merged);
    return merged;
  }
  getTTS(taskId: string): TTSAudioSegment[] | undefined {
    return this.ttsSegments.get(taskId);
  }
  getTTSByLanguage(taskId: string, lang: LanguageCode): TTSAudioSegment[] {
    return (this.ttsSegments.get(taskId) ?? []).filter(s => s.language === lang);
  }

  saveLipSync(taskId: string, lang: LanguageCode, results: LipSyncSegmentResult[]): LipSyncSegmentResult[] {
    if (!this.lipSyncResults.has(taskId)) {
      this.lipSyncResults.set(taskId, new Map());
    }
    const byLang = this.lipSyncResults.get(taskId)!;
    byLang.set(lang, results);
    return results;
  }
  getLipSync(taskId: string, lang?: LanguageCode): LipSyncSegmentResult[] | Record<string, LipSyncSegmentResult[]> | undefined {
    const byLang = this.lipSyncResults.get(taskId);
    if (!byLang) return undefined;
    if (lang) return byLang.get(lang);
    return Object.fromEntries(byLang);
  }

  saveTrack(track: DubbingTrack): DubbingTrack {
    const existing = this.dubbingTracks.get(track.taskId) ?? [];
    const filtered = existing.filter(t => t.language !== track.language);
    filtered.push(track);
    this.dubbingTracks.set(track.taskId, filtered);
    return track;
  }
  getTracks(taskId: string): DubbingTrack[] | undefined {
    return this.dubbingTracks.get(taskId);
  }
  getTrack(taskId: string, lang: LanguageCode): DubbingTrack | undefined {
    return this.dubbingTracks.get(taskId)?.find(t => t.language === lang);
  }

  setVoiceMapping(taskId: string, mapping: Record<string, Partial<Record<LanguageCode, string>>>) {
    this.voiceMappings.set(taskId, mapping);
  }
  getVoiceMapping(taskId: string): Record<string, Partial<Record<LanguageCode, string>>> | undefined {
    return this.voiceMappings.get(taskId);
  }

  setSpeakerProfiles(taskId: string, profiles: TTSSpeakerProfile[]) {
    this.speakerProfiles.set(taskId, profiles);
  }
  getSpeakerProfiles(taskId: string): TTSSpeakerProfile[] | undefined {
    return this.speakerProfiles.get(taskId);
  }
}
