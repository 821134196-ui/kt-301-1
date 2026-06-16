"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultSubtitleStyle = void 0;
exports.generateSRT = generateSRT;
exports.generateVTT = generateVTT;
exports.generateASS = generateASS;
exports.parseSRT = parseSRT;
exports.parseVTT = parseVTT;
exports.defaultSubtitleStyle = {
    fontFamily: 'Arial',
    fontSize: 24,
    primaryColor: '&H00FFFFFF',
    outlineColor: '&H00000000',
    backColor: '&H80000000',
    bold: true,
    italic: false,
    alignment: 2,
    outline: 2,
    shadow: 1,
    marginV: 20,
    marginH: 20,
};
function formatMs(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const milliseconds = ms % 1000;
    return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)},${pad(milliseconds, 3)}`;
}
function formatVTTTime(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const milliseconds = ms % 1000;
    return `${pad(hours, 2)}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(milliseconds, 3)}`;
}
function formatASSTime(ms) {
    const totalSeconds = Math.floor(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const centiseconds = Math.floor((ms % 1000) / 10);
    return `${hours}:${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(centiseconds, 2)}`;
}
function pad(n, len) {
    return String(n).padStart(len, '0');
}
function generateSRT(entries) {
    const lines = [];
    entries
        .filter(e => e.text && e.text.trim())
        .sort((a, b) => a.startTimeMs - b.startTimeMs)
        .forEach((entry, idx) => {
        lines.push(String(idx + 1));
        lines.push(`${formatMs(entry.startTimeMs)} --> ${formatMs(entry.endTimeMs)}`);
        lines.push(entry.text.replace(/\r?\n/g, '\r\n'));
        lines.push('');
    });
    return lines.join('\r\n');
}
function generateVTT(entries) {
    const lines = ['WEBVTT', ''];
    entries
        .filter(e => e.text && e.text.trim())
        .sort((a, b) => a.startTimeMs - b.startTimeMs)
        .forEach((entry) => {
        lines.push(`${formatVTTTime(entry.startTimeMs)} --> ${formatVTTTime(entry.endTimeMs)}`);
        lines.push(entry.text);
        lines.push('');
    });
    return lines.join('\n');
}
function generateASS(entries, style) {
    const s = style ?? exports.defaultSubtitleStyle;
    const header = `[Script Info]
Title: Generated Subtitles
ScriptType: v4.00+
Collisions: Normal
PlayDepth: 0
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${s.fontFamily},${s.fontSize},${s.primaryColor},&H000000FF,${s.outlineColor},${s.backColor},${s.bold ? -1 : 0},${s.italic ? -1 : 0},0,0,100,100,0,0,1,${s.outline},${s.shadow},${s.alignment},${s.marginH},${s.marginH},${s.marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
    const dialogues = [];
    entries
        .filter(e => e.text && e.text.trim())
        .sort((a, b) => a.startTimeMs - b.startTimeMs)
        .forEach((entry) => {
        const escaped = entry.text.replace(/\r?\n/g, '\\N');
        dialogues.push(`Dialogue: 0,${formatASSTime(entry.startTimeMs)},${formatASSTime(entry.endTimeMs)},Default,,0,0,0,,${escaped}`);
    });
    return header + dialogues.join('\n') + '\n';
}
function parseSRT(content) {
    const entries = [];
    const blocks = content.replace(/\r\n/g, '\n').split(/\n\n+/);
    for (const block of blocks) {
        const lines = block.split('\n').filter(l => l.trim());
        if (lines.length < 2)
            continue;
        let idx = 0;
        if (/^\d+$/.test(lines[0].trim())) {
            idx = 1;
        }
        if (idx >= lines.length)
            continue;
        const timeMatch = lines[idx].match(/(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)/);
        if (!timeMatch)
            continue;
        const startMs = (+timeMatch[1]) * 3600000 +
            (+timeMatch[2]) * 60000 +
            (+timeMatch[3]) * 1000 +
            (+timeMatch[4]);
        const endMs = (+timeMatch[5]) * 3600000 +
            (+timeMatch[6]) * 60000 +
            (+timeMatch[7]) * 1000 +
            (+timeMatch[8]);
        const textLines = lines.slice(idx + 1);
        const text = textLines.join('\n').trim();
        if (!text)
            continue;
        entries.push({
            id: `parsed_${entries.length}`,
            index: entries.length,
            startTimeMs: startMs,
            endTimeMs: endMs,
            text,
            language: 'en-US',
        });
    }
    return entries;
}
function parseVTT(content) {
    const entries = [];
    const lines = content.replace(/\r\n/g, '\n').split('\n');
    let i = 0;
    while (i < lines.length && !lines[i].includes('-->')) {
        i++;
    }
    while (i < lines.length) {
        const line = lines[i].trim();
        const timeMatch = line.match(/(\d+):(\d+):(\d+)[.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[.](\d+)/)
            || line.match(/(\d+):(\d+)[.](\d+)\s*-->\s*(\d+):(\d+)[.](\d+)/);
        if (!timeMatch) {
            i++;
            continue;
        }
        let startMs, endMs;
        if (timeMatch.length === 9) {
            startMs =
                (+timeMatch[1]) * 3600000 +
                    (+timeMatch[2]) * 60000 +
                    (+timeMatch[3]) * 1000 +
                    (+timeMatch[4]);
            endMs =
                (+timeMatch[5]) * 3600000 +
                    (+timeMatch[6]) * 60000 +
                    (+timeMatch[7]) * 1000 +
                    (+timeMatch[8]);
        }
        else {
            startMs =
                (+timeMatch[1]) * 60000 +
                    (+timeMatch[2]) * 1000 +
                    (+timeMatch[3] * 10);
            endMs =
                (+timeMatch[4]) * 60000 +
                    (+timeMatch[5]) * 1000 +
                    (+timeMatch[6] * 10);
        }
        i++;
        const textLines = [];
        while (i < lines.length && lines[i].trim() !== '') {
            if (lines[i].includes('-->'))
                break;
            textLines.push(lines[i]);
            i++;
        }
        const text = textLines.join('\n').trim();
        if (text) {
            entries.push({
                id: `parsed_${entries.length}`,
                index: entries.length,
                startTimeMs: startMs,
                endTimeMs: endMs,
                text,
                language: 'en-US',
            });
        }
        i++;
    }
    return entries;
}
//# sourceMappingURL=subtitle-formats.js.map