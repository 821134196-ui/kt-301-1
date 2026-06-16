import type { SubtitleTrack, SubtitleStyle, SubtitleFormat, LanguageCode } from '@videoloc/common';

export class SubtitleRepository {
  tracks: Map<string, SubtitleTrack[]> = new Map();
  styles: Map<string, SubtitleStyle> = new Map();
  burnedVideos: Map<string, string> = new Map();

  saveTrack(track: SubtitleTrack): SubtitleTrack {
    const existing = this.tracks.get(track.taskId) ?? [];
    const filtered = existing.filter(
      t => !(t.language === track.language && t.format === track.format)
    );
    filtered.push(track);
    this.tracks.set(track.taskId, filtered);
    return track;
  }
  getTracks(taskId: string): SubtitleTrack[] | undefined {
    return this.tracks.get(taskId);
  }
  getTrack(taskId: string, lang: LanguageCode, format: SubtitleFormat): SubtitleTrack | undefined {
    return this.tracks.get(taskId)?.find(t => t.language === lang && t.format === format);
  }

  saveStyle(id: string, style: SubtitleStyle): SubtitleStyle {
    this.styles.set(id, style);
    return style;
  }
  getStyle(id: string): SubtitleStyle | undefined {
    return this.styles.get(id);
  }
  listStyles(): SubtitleStyle[] {
    return Array.from(this.styles.values());
  }

  setBurnedVideo(taskId: string, lang: LanguageCode, url: string) {
    this.burnedVideos.set(`${taskId}_${lang}`, url);
  }
  getBurnedVideo(taskId: string, lang: LanguageCode): string | undefined {
    return this.burnedVideos.get(`${taskId}_${lang}`);
  }
}
