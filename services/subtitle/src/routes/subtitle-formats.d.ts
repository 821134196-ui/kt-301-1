import type { SubtitleEntry, SubtitleStyle } from '@videoloc/common';
export declare const defaultSubtitleStyle: SubtitleStyle;
export declare function generateSRT(entries: SubtitleEntry[]): string;
export declare function generateVTT(entries: SubtitleEntry[]): string;
export declare function generateASS(entries: SubtitleEntry[], style?: SubtitleStyle): string;
export declare function parseSRT(content: string): SubtitleEntry[];
export declare function parseVTT(content: string): SubtitleEntry[];
