"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildVideoLocalizationDAG = buildVideoLocalizationDAG;
function buildVideoLocalizationDAG(builder, ctx) {
    const { taskId, config, video, segments, targetLanguages } = ctx;
    const mediaTranscode = builder.addNode({
        type: 'media_transcode',
        name: 'Media Transcode',
        maxRetries: 2,
        payload: { videoId: video.id },
    });
    const audioExtract = builder.addNode({
        type: 'audio_extract',
        name: 'Extract Audio Track',
        dependencies: [mediaTranscode],
        payload: { videoId: video.id },
    });
    const mediaSegment = builder.addNode({
        type: 'media_segment',
        name: `Segment Media (${segments.length} segments, strategy=${config.segmentStrategy})`,
        dependencies: [audioExtract],
        payload: { videoId: video.id, segmentCount: segments.length },
    });
    const speakerDiarizationNode = config.speakerSeparation
        ? builder.addNode({
            type: 'speaker_diarization',
            name: 'Speaker Diarization',
            dependencies: [mediaSegment],
            payload: { videoId: video.id },
        })
        : mediaSegment;
    const asrTranscribe = builder.addNode({
        type: 'asr_transcribe',
        name: `ASR Transcribe (${segments.length} segments, lang=${config.sourceLanguage})`,
        dependencies: [speakerDiarizationNode],
        payload: {
            videoId: video.id,
            language: config.sourceLanguage,
            segmentIds: segments.map(s => s.id),
            provider: config.asrProvider,
        },
    });
    const glossaryPreprocess = builder.addNode({
        type: 'glossary_preprocess',
        name: `Glossary Preprocess (${config.glossaryIds?.length ?? 0} glossaries)`,
        dependencies: [asrTranscribe],
        payload: { glossaryIds: config.glossaryIds ?? [] },
    });
    const translationNodesByLang = {};
    for (const lang of targetLanguages) {
        translationNodesByLang[lang] = builder.addNode({
            type: 'machine_translate',
            name: `Translate to ${lang} (${segments.length} segments)`,
            dependencies: [glossaryPreprocess],
            language: lang,
            payload: {
                targetLang: lang,
                sourceLang: config.sourceLanguage,
                segmentCount: segments.length,
                provider: config.translatorProvider,
            },
        });
    }
    const humanReviewNode = config.requireHumanReview && config.reviewStages.includes('translation')
        ? builder.addFanIn(Object.values(translationNodesByLang), {
            type: 'human_review_translation',
            name: 'Human Review Translations',
            payload: {
                languages: targetLanguages,
                stage: 'translation',
            },
        })
        : null;
    const translationExitNodes = humanReviewNode
        ? [humanReviewNode]
        : Object.values(translationNodesByLang);
    const ttsNodesByLang = {};
    for (const lang of targetLanguages) {
        const deps = humanReviewNode
            ? [humanReviewNode]
            : [translationNodesByLang[lang]];
        ttsNodesByLang[lang] = builder.addNode({
            type: 'tts_synthesize',
            name: `TTS Synthesize ${lang}`,
            dependencies: deps,
            language: lang,
            payload: {
                language: lang,
                segmentCount: segments.length,
                provider: config.ttsProvider,
                voiceMapping: config.ttsVoiceMapping,
            },
        });
    }
    const durationAlignNodesByLang = {};
    for (const lang of targetLanguages) {
        durationAlignNodesByLang[lang] = builder.addNode({
            type: 'duration_align',
            name: `Duration Align ${lang}`,
            dependencies: [ttsNodesByLang[lang]],
            language: lang,
            payload: { language: lang, segmentCount: segments.length },
        });
    }
    const lipSyncNodesByLang = {};
    for (const lang of targetLanguages) {
        lipSyncNodesByLang[lang] = builder.addNode({
            type: 'lip_sync',
            name: `Lip Sync ${lang} (quality=${config.lipSyncQuality ?? 'balanced'})`,
            dependencies: [durationAlignNodesByLang[lang]],
            language: lang,
            payload: {
                language: lang,
                segmentCount: segments.length,
                quality: config.lipSyncQuality,
                provider: config.lipSyncProvider,
            },
        });
    }
    const lipSyncQualityNodesByLang = {};
    for (const lang of targetLanguages) {
        lipSyncQualityNodesByLang[lang] = builder.addNode({
            type: 'lip_sync_quality_check',
            name: `Lip Sync Quality Check ${lang}`,
            dependencies: [lipSyncNodesByLang[lang]],
            language: lang,
            payload: { language: lang, threshold: 0.7 },
        });
    }
    const subtitleGenerateNodes = [];
    if (config.generateSubtitles) {
        for (const lang of [config.sourceLanguage, ...targetLanguages]) {
            const deps = lang === config.sourceLanguage
                ? [asrTranscribe]
                : Object.values(translationNodesByLang);
            subtitleGenerateNodes.push(builder.addNode({
                type: 'subtitle_generate',
                name: `Generate ${lang} Subtitles (${config.subtitleFormats.join(',')})`,
                dependencies: deps,
                language: lang,
                payload: {
                    language: lang,
                    formats: config.subtitleFormats,
                    burnIn: config.burnSubtitles,
                },
            }));
        }
    }
    const subtitleBurnNodes = [];
    if (config.burnSubtitles && config.generateSubtitles) {
        for (const lang of [config.sourceLanguage, ...targetLanguages]) {
            subtitleBurnNodes.push(builder.addNode({
                type: 'subtitle_burn',
                name: `Burn ${lang} Subtitles`,
                dependencies: [...Object.values(lipSyncQualityNodesByLang), ...subtitleGenerateNodes],
                language: lang,
                payload: { language: lang },
            }));
        }
    }
    const finalNodes = [
        ...Object.values(lipSyncQualityNodesByLang),
        ...subtitleGenerateNodes,
        ...subtitleBurnNodes,
    ];
    const finalComposite = builder.addFanIn(finalNodes, {
        type: 'final_composite',
        name: 'Final Composite & Package Outputs',
        payload: {
            languages: targetLanguages,
            subtitleFormats: config.subtitleFormats,
            burnSubtitles: config.burnSubtitles,
        },
    });
    const timelineReview = config.requireHumanReview && config.reviewStages.includes('final')
        ? builder.addNode({
            type: 'timeline_review',
            name: 'Timeline Review & Approval',
            dependencies: [finalComposite],
            payload: { stages: config.reviewStages },
        })
        : finalComposite;
    const billingCalculate = builder.addNode({
        type: 'billing_calculate',
        name: 'Billing & Usage Calculation',
        dependencies: [timelineReview],
        payload: {
            videoDurationMs: video.durationMs,
            sourceLang: config.sourceLanguage,
            targetLanguages,
            segmentCount: segments.length,
        },
    });
    return {
        builder,
        entryNode: mediaTranscode,
        exitNode: billingCalculate,
        nodesByType: {
            mediaTranscode,
            audioExtract,
            mediaSegment,
            speakerDiarization: speakerDiarizationNode,
            asrTranscribe,
            glossaryPreprocess,
            translations: translationNodesByLang,
            humanReview: humanReviewNode,
            tts: ttsNodesByLang,
            durationAlign: durationAlignNodesByLang,
            lipSync: lipSyncNodesByLang,
            lipSyncQuality: lipSyncQualityNodesByLang,
            subtitleGenerate: subtitleGenerateNodes,
            subtitleBurn: subtitleBurnNodes,
            finalComposite,
            timelineReview,
            billingCalculate,
        },
    };
}
//# sourceMappingURL=dag-pipeline.js.map