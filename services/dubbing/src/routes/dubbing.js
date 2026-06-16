"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DubbingRepository = void 0;
exports.createDubbingRoutes = createDubbingRoutes;
const express_1 = require("express");
const zod_1 = require("zod");
const uuid_1 = require("uuid");
const common_1 = require("@videoloc/common");
class DubbingRepository {
    ttsSegments = new Map();
    lipSyncResults = new Map();
    dubbingTracks = new Map();
    voiceMappings = new Map();
    speakerProfiles = new Map();
    saveTTS(taskId, segments) {
        const existing = this.ttsSegments.get(taskId) ?? [];
        const byKey = new Map(existing.map(s => [`${s.segmentId}_${s.language}`, s]));
        for (const s of segments) {
            byKey.set(`${s.segmentId}_${s.language}`, s);
        }
        const merged = Array.from(byKey.values());
        this.ttsSegments.set(taskId, merged);
        return merged;
    }
    getTTS(taskId) {
        return this.ttsSegments.get(taskId);
    }
    getTTSByLanguage(taskId, lang) {
        return (this.ttsSegments.get(taskId) ?? []).filter(s => s.language === lang);
    }
    saveLipSync(taskId, lang, results) {
        if (!this.lipSyncResults.has(taskId)) {
            this.lipSyncResults.set(taskId, new Map());
        }
        const byLang = this.lipSyncResults.get(taskId);
        byLang.set(lang, results);
        return results;
    }
    getLipSync(taskId, lang) {
        const byLang = this.lipSyncResults.get(taskId);
        if (!byLang)
            return undefined;
        if (lang)
            return byLang.get(lang);
        return Object.fromEntries(byLang);
    }
    saveTrack(track) {
        const existing = this.dubbingTracks.get(track.taskId) ?? [];
        const filtered = existing.filter(t => t.language !== track.language);
        filtered.push(track);
        this.dubbingTracks.set(track.taskId, filtered);
        return track;
    }
    getTracks(taskId) {
        return this.dubbingTracks.get(taskId);
    }
    getTrack(taskId, lang) {
        return this.dubbingTracks.get(taskId)?.find(t => t.language === lang);
    }
    setVoiceMapping(taskId, mapping) {
        this.voiceMappings.set(taskId, mapping);
    }
    getVoiceMapping(taskId) {
        return this.voiceMappings.get(taskId);
    }
    setSpeakerProfiles(taskId, profiles) {
        this.speakerProfiles.set(taskId, profiles);
    }
    getSpeakerProfiles(taskId) {
        return this.speakerProfiles.get(taskId);
    }
}
exports.DubbingRepository = DubbingRepository;
const SynthesizeSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    segments: zod_1.z.array(zod_1.z.object({
        segmentId: zod_1.z.string(),
        text: zod_1.z.string(),
        language: zod_1.z.string(),
        startTimeMs: zod_1.z.number(),
        endTimeMs: zod_1.z.number(),
        translationResultId: zod_1.z.string().optional(),
        speakerId: zod_1.z.string().optional(),
    })),
    options: zod_1.z.object({
        voiceMapping: zod_1.z.record(zod_1.z.string(), zod_1.z.record(zod_1.z.string(), zod_1.z.string())).optional(),
        speed: zod_1.z.number().optional(),
        pitch: zod_1.z.number().optional(),
        emotion: zod_1.z.string().optional(),
        sampleRate: zod_1.z.number().optional(),
        outputFormat: zod_1.z.string().optional(),
        maxStretchRatio: zod_1.z.number().optional(),
    }).optional(),
});
const LipSyncSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    videoUrl: zod_1.z.string(),
    audioUrl: zod_1.z.string().optional(),
    language: zod_1.z.string(),
    segments: zod_1.z.array(zod_1.z.object({
        segmentId: zod_1.z.string(),
        videoClipUrl: zod_1.z.string().optional(),
        audioClipUrl: zod_1.z.string(),
        startTimeMs: zod_1.z.number(),
        endTimeMs: zod_1.z.number(),
        speakerId: zod_1.z.string().optional(),
    })),
    options: zod_1.z.object({
        quality: zod_1.z.enum(['fast', 'balanced', 'high']).optional(),
        resolution: zod_1.z.object({ width: zod_1.z.number(), height: zod_1.z.number() }).optional(),
        fps: zod_1.z.number().optional(),
        outputFormat: zod_1.z.string().optional(),
    }).optional(),
});
const AlignTimelineSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    language: zod_1.z.string(),
    timeline: zod_1.z.any(),
});
const VoiceMappingSchema = zod_1.z.object({
    taskId: zod_1.z.string(),
    voiceMapping: zod_1.z.record(zod_1.z.string(), zod_1.z.record(zod_1.z.string(), zod_1.z.string())),
});
function createDubbingRoutes(ttsProvider, lipSyncProvider, timelineAligner, repository) {
    const router = (0, express_1.Router)();
    router.get('/voices', async (req, res) => {
        const lang = req.query.lang;
        const voices = await ttsProvider.listVoices(lang);
        res.json({ voices, count: voices.length });
    });
    router.get('/voices/:voiceId', async (req, res) => {
        const voice = await ttsProvider.getVoice(req.params.voiceId);
        if (!voice)
            return res.status(404).json({ error: 'Voice not found' });
        res.json({ voice });
    });
    router.post('/voice-mapping', (req, res) => {
        const parseResult = VoiceMappingSchema.safeParse(req.body);
        if (!parseResult.success) {
            return res.status(400).json({ error: parseResult.error.errors });
        }
        const { taskId, voiceMapping } = parseResult.data;
        repository.setVoiceMapping(taskId, voiceMapping);
        res.json({ taskId, voiceMapping });
    });
    router.get('/voice-mapping/:taskId', (req, res) => {
        const mapping = repository.getVoiceMapping(req.params.taskId);
        res.json({ taskId: req.params.taskId, voiceMapping: mapping ?? {} });
    });
    router.post('/tts/synthesize', async (req, res) => {
        try {
            const parseResult = SynthesizeSchema.safeParse(req.body);
            if (!parseResult.success) {
                return res.status(400).json({ error: parseResult.error.errors });
            }
            const { taskId, segments, options } = parseResult.data;
            const voiceMapping = options?.voiceMapping;
            const ttsSegments = [];
            const perLanguageOptions = new Map();
            for (const seg of segments) {
                const lang = seg.language;
                ttsSegments.push({
                    ...seg,
                    language: lang,
                });
                const opts = {
                    speed: options?.speed,
                    pitch: options?.pitch,
                    emotion: options?.emotion,
                    sampleRate: options?.sampleRate,
                    outputFormat: options?.outputFormat,
                    targetDurationMs: seg.endTimeMs - seg.startTimeMs,
                    maxStretchRatio: options?.maxStretchRatio,
                };
                if (voiceMapping && seg.speakerId) {
                    opts.voiceId = voiceMapping[seg.speakerId]?.[lang];
                }
                opts.speakerId = seg.speakerId;
                perLanguageOptions.set(seg.segmentId, opts);
            }
            const results = [];
            const languages = new Set(segments.map(s => s.language));
            for (const lang of languages) {
                const langSegments = ttsSegments.filter(s => s.language === lang);
                const firstSeg = langSegments[0];
                const opts = perLanguageOptions.get(firstSeg.segmentId) ?? {};
                const batchResult = await ttsProvider.synthesize(taskId, langSegments, opts);
                results.push(...batchResult.segments);
            }
            repository.saveTTS(taskId, results);
            const byLanguage = {};
            for (const r of results) {
                if (!byLanguage[r.language])
                    byLanguage[r.language] = [];
                byLanguage[r.language].push(r);
            }
            const overflowCount = results.filter(r => {
                const adj = (0, common_1.adjustTTSDuration)(r.originalDurationMs, r.targetDurationMs);
                return adj.overflow;
            }).length;
            res.json({
                taskId,
                segments: results,
                count: results.length,
                byLanguage: Object.fromEntries(Object.entries(byLanguage).map(([lang, segs]) => [
                    lang,
                    {
                        count: segs.length,
                        totalDuration: segs.reduce((s, r) => s + r.targetDurationMs, 0),
                        avgStretch: segs.reduce((s, r) => s + r.stretchRatio, 0) / segs.length,
                    },
                ])),
                overflowCount,
                totalDurationMs: results.reduce((s, r) => s + r.targetDurationMs, 0),
            });
        }
        catch (err) {
            console.error('[tts] synthesize error:', err);
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.post('/tts/single', async (req, res) => {
        try {
            const { taskId, text, language, options } = req.body;
            const result = await ttsProvider.synthesizeSingle(taskId, text, language, options);
            const estimated = await ttsProvider.estimateDuration(text, language, options);
            res.json({ audio: result, estimatedDuration: estimated });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.get('/tts/:taskId', (req, res) => {
        const { taskId } = req.params;
        const { lang } = req.query;
        const all = repository.getTTS(taskId);
        if (!all)
            return res.status(404).json({ error: 'TTS segments not found' });
        const filtered = lang ? all.filter(s => s.language === lang) : all;
        const byLang = {};
        for (const s of filtered) {
            if (!byLang[s.language])
                byLang[s.language] = [];
            byLang[s.language].push(s);
        }
        res.json({ taskId, segments: filtered, byLanguage: byLang, count: filtered.length });
    });
    router.post('/timeline/align', async (req, res) => {
        try {
            const parseResult = AlignTimelineSchema.safeParse(req.body);
            if (!parseResult.success) {
                return res.status(400).json({ error: parseResult.error.errors });
            }
            const { taskId, language, timeline } = parseResult.data;
            const tl = timeline;
            const lang = language;
            const result = timelineAligner.alignTimeline(tl, lang);
            const validation = timelineAligner.validateAlignment({ ...tl, segments: result.alignedSegments }, lang);
            const updatedTTSSegments = [];
            for (const seg of result.alignedSegments) {
                const tts = seg.tts[lang];
                if (tts)
                    updatedTTSSegments.push(tts);
            }
            if (updatedTTSSegments.length > 0) {
                repository.saveTTS(taskId, updatedTTSSegments);
            }
            res.json({
                taskId,
                language: lang,
                alignedSegments: result.alignedSegments,
                alignmentResults: result.alignmentResults,
                stats: result.stats,
                validation,
            });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.post('/lipsync/sync', async (req, res) => {
        try {
            const parseResult = LipSyncSchema.safeParse(req.body);
            if (!parseResult.success) {
                return res.status(400).json({ error: parseResult.error.errors });
            }
            const { taskId, videoUrl, audioUrl, language, segments, options } = parseResult.data;
            const lang = language;
            const ttsSegments = repository.getTTS(taskId);
            const inputs = segments.map(s => ({
                ...s,
                language: lang,
                videoClipUrl: s.videoClipUrl ?? videoUrl,
                audioClipUrl: s.audioClipUrl ?? (ttsSegments?.find(t => t.segmentId === s.segmentId && t.language === lang)?.audioUrl),
            }));
            const result = await lipSyncProvider.sync(taskId, videoUrl, audioUrl ?? `stub://tts/${taskId}/composite_${lang}.mp3`, inputs, options);
            repository.saveLipSync(taskId, lang, result.results);
            const lowQualitySegments = result.results.filter(r => r.qualityScore < 0.7).length;
            const lipSyncTrack = {
                id: `lipsync_${taskId}_${lang}_${(0, uuid_1.v4)().slice(0, 6)}`,
                taskId,
                language: lang,
                videoUrl: result.compositeVideoUrl ?? '',
                qualityScore: result.overallQualityScore,
                details: {
                    lipSyncConfidence: result.overallQualityScore,
                },
                warningMessages: result.warnings,
                createdAt: new Date(),
            };
            res.json({
                taskId,
                language: lang,
                segments: result.results,
                compositeVideoUrl: result.compositeVideoUrl,
                overallQualityScore: result.overallQualityScore,
                lowQualityCount: lowQualitySegments,
                warnings: result.warnings,
                track: lipSyncTrack,
            });
        }
        catch (err) {
            console.error('[lipsync] sync error:', err);
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.post('/lipsync/evaluate', async (req, res) => {
        try {
            const { taskId, syncedVideoUrl, originalVideoUrl } = req.body;
            const report = await lipSyncProvider.evaluateQuality(taskId, syncedVideoUrl, originalVideoUrl);
            res.json({ taskId, qualityReport: report });
        }
        catch (err) {
            res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' });
        }
    });
    router.get('/lipsync/:taskId', (req, res) => {
        const { taskId } = req.params;
        const { lang } = req.query;
        const results = repository.getLipSync(taskId, lang ? lang : undefined);
        if (!results)
            return res.status(404).json({ error: 'Lip sync results not found' });
        res.json({ taskId, results });
    });
    router.post('/tracks/compose', (req, res) => {
        const { taskId, language, speakerProfiles } = req.body;
        const ttsSegs = repository.getTTSByLanguage(taskId, language);
        if (ttsSegs.length === 0) {
            return res.status(404).json({ error: `No TTS segments for task ${taskId} and language ${language}` });
        }
        const totalDuration = ttsSegs.reduce((s, t) => s + t.targetDurationMs, 0);
        const track = {
            id: `track_${taskId}_${language}_${(0, uuid_1.v4)().slice(0, 6)}`,
            taskId,
            language,
            speakerProfiles,
            audioUrl: `stub://storage/${taskId}/tracks/${language}/composite.mp3`,
            format: 'mp3',
            sampleRate: 22050,
            channels: 1,
            durationMs: totalDuration,
            segments: ttsSegs.map(t => ({
                segmentId: t.segmentId,
                startTimeMs: t.startTimeMs,
                endTimeMs: t.endTimeMs,
                audioUrl: t.audioUrl,
                language,
                speakerId: t.speakerId,
            })),
            createdAt: new Date(),
        };
        repository.saveTrack(track);
        res.json({ track, segmentCount: ttsSegs.length, totalDurationMs: totalDuration });
    });
    router.get('/tracks/:taskId', (req, res) => {
        const { taskId } = req.params;
        const { lang } = req.query;
        const tracks = repository.getTracks(taskId);
        if (!tracks)
            return res.status(404).json({ error: 'Tracks not found' });
        const filtered = lang ? tracks.filter(t => t.language === lang) : tracks;
        res.json({ taskId, tracks: filtered, count: filtered.length });
    });
    return router;
}
//# sourceMappingURL=dubbing.js.map