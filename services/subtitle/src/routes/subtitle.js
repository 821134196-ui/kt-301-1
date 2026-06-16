"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SubtitleRepository = void 0;
exports.createSubtitleRoutes = createSubtitleRoutes;
const express_1 = require("express");
const zod_1 = require("zod");
const uuid_1 = require("uuid");
const subtitle_formats_1 = require("./subtitle-formats");
class SubtitleRepository {
    tracks = new Map();
    styles = new Map();
    burnedVideos = new Map();
    saveTrack(track) {
        const existing = this.tracks.get(track.taskId) ?? [];
        const filtered = existing.filter(t => !(t.language === track.language && t.format === track.format));
        filtered.push(track);
        this.tracks.set(track.taskId, filtered);
        return track;
    }
    getTracks(taskId) {
        return this.tracks.get(taskId);
    }
    getTrack(taskId, lang, format) {
        return this.tracks.get(taskId)?.find(t => t.language === lang && t.format === format);
    }
    saveStyle(id, style) {
        this.styles.set(id, style);
        return style;
    }
    getStyle(id) {
        return this.styles.get(id);
    }
    listStyles() {
        return Array.from(this.styles.values());
    }
    setBurnedVideo(taskId, lang, url) {
        this.burnedVideos.set(`${taskId}_${lang}`, url);
    }
    getBurnedVideo(taskId, lang) {
        return this.burnedVideos.get(`${taskId}_${lang}`);
    }
}
exports.SubtitleRepository = SubtitleRepository;
const GenerateFromTranslationsSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    translations: zod_1.z.array(zod_1.z.object({
        segmentId: zod_1.z.string(),
        sourceText: zod_1.z.string(),
        targetText: zod_1.z.string(),
        sourceLang: zod_1.z.string(),
        targetLang: zod_1.z.string(),
        startTimeMs: zod_1.z.number(),
        endTimeMs: zod_1.z.number(),
    })),
    format: zod_1.z.enum(['srt', 'vtt', 'ass']),
    styleId: zod_1.z.string().optional(),
});
const GenerateFromTimelineSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    timeline: zod_1.z.any(),
    targetLanguages: zod_1.z.array(zod_1.z.string()),
    formats: zod_1.z.array(zod_1.z.enum(['srt', 'vtt', 'ass'])),
    styleId: zod_1.z.string().optional(),
    generateFrom: zod_1.z.enum(['asr', 'translation']).default('translation'),
});
const StyleSchema = zod_1.z.object({
    fontFamily: zod_1.z.string().default('Arial'),
    fontSize: zod_1.z.number().default(24),
    primaryColor: zod_1.z.string().default('&H00FFFFFF'),
    outlineColor: zod_1.z.string().default('&H00000000'),
    backColor: zod_1.z.string().default('&H80000000'),
    bold: zod_1.z.boolean().default(true),
    italic: zod_1.z.boolean().default(false),
    alignment: zod_1.z.number().default(2),
    outline: zod_1.z.number().default(2),
    shadow: zod_1.z.number().default(1),
    marginV: zod_1.z.number().default(20),
    marginH: zod_1.z.number().default(20),
});
const BurnSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    videoUrl: zod_1.z.string(),
    subtitleUrl: zod_1.z.string(),
    language: zod_1.z.string(),
    format: zod_1.z.enum(['srt', 'vtt', 'ass']),
    styleId: zod_1.z.string().optional(),
    outputFormat: zod_1.z.string().optional(),
});
function createSubtitleRoutes(repository) {
    const router = (0, express_1.Router)();
    router.post('/styles', (req, res) => {
        const parseResult = StyleSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const id = `style_${(0, uuid_1.v4)().slice(0, 8)}`;
        const style = repository.saveStyle(id, { ...parseResult.data });
        res.status(201).json({ id, style });
    });
    router.get('/styles', (_req, res) => {
        res.json({ styles: repository.listStyles() });
    });
    router.get('/styles/default', (_req, res) => {
        res.json({ id: 'default', style: subtitle_formats_1.defaultSubtitleStyle });
    });
    router.get('/styles/:id', (req, res) => {
        const s = repository.getStyle(req.params.id);
        if (!s)
            return res.status(404).json({ error: 'Style not found' });
        res.json({ id: req.params.id, style: s });
    });
    router.post('/generate/from-translations', (req, res) => {
        const parseResult = GenerateFromTranslationsSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const { taskId, translations, format, styleId } = parseResult.data;
        const fmt = format;
        const byLanguage = new Map();
        for (const tr of translations) {
            const lang = tr.targetLang;
            if (!byLanguage.has(lang))
                byLanguage.set(lang, []);
            byLanguage.get(lang).push({
                id: `sub_${tr.segmentId}`,
                index: byLanguage.get(lang).length,
                startTimeMs: tr.startTimeMs,
                endTimeMs: tr.endTimeMs,
                text: tr.targetText,
                language: lang,
                styleId,
            });
        }
        const tracks = [];
        for (const [lang, entries] of byLanguage) {
            entries.sort((a, b) => a.startTimeMs - b.startTimeMs);
            entries.forEach((e, i) => (e.index = i));
            const content = this_generateSubtitle(entries, fmt);
            const contentUrl = `stub://storage/${taskId}/subtitles/${lang}_${Date.now()}.${fmt}`;
            const track = {
                id: `track_${taskId}_${lang}_${fmt}_${(0, uuid_1.v4)().slice(0, 6)}`,
                taskId,
                language: lang,
                format: fmt,
                contentUrl,
                style: styleId ? repository.getStyle(styleId) : undefined,
                entries,
                createdAt: new Date(),
            };
            tracks.push(repository.saveTrack(track));
        }
        res.json({
            taskId,
            tracks,
            formats: [fmt],
            languages: Array.from(byLanguage.keys()),
        });
    });
    router.post('/generate/from-timeline', (req, res) => {
        const parseResult = GenerateFromTimelineSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const { taskId, timeline, targetLanguages, formats, styleId, generateFrom } = parseResult.data;
        const segs = timeline.segments;
        const tracks = [];
        for (const lang of targetLanguages) {
            const language = lang;
            const entries = [];
            for (const seg of segs) {
                let text = '';
                if (generateFrom === 'asr') {
                    text = seg.asr?.text ?? '';
                }
                else {
                    text = seg.translations[language]?.selectedTranslation ?? seg.asr?.text ?? '';
                }
                if (!text)
                    continue;
                entries.push({
                    id: `sub_${seg.id}_${lang}`,
                    index: entries.length,
                    startTimeMs: seg.source.startTimeMs,
                    endTimeMs: seg.source.endTimeMs,
                    text,
                    language,
                    styleId,
                });
            }
            entries.sort((a, b) => a.startTimeMs - b.startTimeMs);
            entries.forEach((e, i) => (e.index = i));
            for (const fmt of formats) {
                const format = fmt;
                const content = this_generateSubtitle(entries, format);
                const contentUrl = `stub://storage/${taskId}/subtitles/${lang}_${format}_${Date.now()}.${format}`;
                const track = {
                    id: `track_${taskId}_${lang}_${format}_${(0, uuid_1.v4)().slice(0, 6)}`,
                    taskId,
                    language,
                    format,
                    contentUrl,
                    style: styleId ? repository.getStyle(styleId) : undefined,
                    entries,
                    createdAt: new Date(),
                };
                tracks.push(repository.saveTrack(track));
            }
        }
        res.json({
            taskId,
            tracks,
            formats,
            languages: targetLanguages,
            totalEntries: tracks.reduce((s, t) => s + t.entries.length, 0),
        });
    });
    router.get('/tracks/:taskId', (req, res) => {
        const { taskId } = req.params;
        const { lang, format } = req.query;
        const all = repository.getTracks(taskId);
        if (!all)
            return res.status(404).json({ error: 'Subtitle tracks not found' });
        let filtered = all;
        if (lang)
            filtered = filtered.filter(t => t.language === lang);
        if (format)
            filtered = filtered.filter(t => t.format === format);
        const byLang = {};
        for (const t of filtered) {
            if (!byLang[t.language])
                byLang[t.language] = [];
            byLang[t.language].push(t);
        }
        res.json({ taskId, tracks: filtered, byLanguage: byLang, count: filtered.length });
    });
    router.get('/tracks/:taskId/export', (req, res) => {
        const { taskId } = req.params;
        const { lang, format } = req.query;
        if (!lang || !format) {
            return res.status(400).json({ error: 'lang and format query params required' });
        }
        const track = repository.getTrack(taskId, lang, format);
        if (!track)
            return res.status(404).json({ error: 'Track not found' });
        const content = this_generateSubtitle(track.entries, track.format);
        res.setHeader('Content-Type', this_getContentType(track.format));
        res.setHeader('Content-Disposition', `attachment; filename="subtitles_${taskId}_${lang}.${track.format}"`);
        res.send(content);
    });
    router.post('/tracks/:taskId/convert', (req, res) => {
        const { taskId } = req.params;
        const { lang, fromFormat, toFormat } = req.body;
        const fromTrack = repository.getTrack(taskId, lang, fromFormat);
        if (!fromTrack)
            return res.status(404).json({ error: 'Source track not found' });
        const content = this_generateSubtitle(fromTrack.entries, toFormat);
        const contentUrl = `stub://storage/${taskId}/subtitles/${lang}_${toFormat}_${Date.now()}.${toFormat}`;
        const newTrack = {
            id: `track_${taskId}_${lang}_${toFormat}_${(0, uuid_1.v4)().slice(0, 6)}`,
            taskId,
            language: lang,
            format: toFormat,
            contentUrl,
            style: fromTrack.style,
            entries: fromTrack.entries,
            createdAt: new Date(),
        };
        repository.saveTrack(newTrack);
        res.json({
            taskId,
            fromFormat,
            toFormat,
            track: newTrack,
        });
    });
    router.post('/parse', (req, res) => {
        const { content, format } = req.body;
        let entries = [];
        try {
            if (format === 'srt')
                entries = (0, subtitle_formats_1.parseSRT)(content);
            else if (format === 'vtt')
                entries = (0, subtitle_formats_1.parseVTT)(content);
            else
                return res.status(400).json({ error: `Parsing for ${format} not implemented` });
            res.json({
                entries,
                count: entries.length,
                duration: entries.length > 0
                    ? entries[entries.length - 1].endTimeMs - entries[0].startTimeMs
                    : 0,
            });
        }
        catch (err) {
            res.status(400).json({ error: err instanceof Error ? err.message : 'Parse error' });
        }
    });
    router.post('/burn', (req, res) => {
        const parseResult = BurnSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const { taskId, videoUrl, language, format, styleId, outputFormat } = parseResult.data;
        const burnedUrl = `stub://storage/${taskId}/burned/${language}_${(0, uuid_1.v4)().slice(0, 6)}.${outputFormat ?? 'mp4'}`;
        repository.setBurnedVideo(taskId, language, burnedUrl);
        const track = repository.getTrack(taskId, language, format);
        res.json({
            taskId,
            language,
            burnedVideoUrl: burnedUrl,
            originalVideoUrl: videoUrl,
            subtitleTrack: track,
            style: styleId ? repository.getStyle(styleId) : undefined,
        });
    });
    router.get('/burned/:taskId/:language', (req, res) => {
        const url = repository.getBurnedVideo(req.params.taskId, req.params.language);
        if (!url)
            return res.status(404).json({ error: 'Burned video not found' });
        res.json({ burnedVideoUrl: url });
    });
    return router;
}
function this_generateSubtitle(entries, format) {
    switch (format) {
        case 'srt': return (0, subtitle_formats_1.generateSRT)(entries);
        case 'vtt': return (0, subtitle_formats_1.generateVTT)(entries);
        case 'ass': return (0, subtitle_formats_1.generateASS)(entries);
    }
}
function this_getContentType(format) {
    switch (format) {
        case 'srt': return 'application/x-subrip';
        case 'vtt': return 'text/vtt';
        case 'ass': return 'text/x-ass';
    }
}
//# sourceMappingURL=subtitle.js.map