import type { TaskDAGBuilder, TaskConfig, LanguageCode } from '@videoloc/common';
import type { SourceVideo, MediaSegment } from '@videoloc/common';
export interface DAGBuildContext {
    taskId: string;
    config: TaskConfig;
    video: SourceVideo;
    segments: MediaSegment[];
    targetLanguages: LanguageCode[];
}
export declare function buildVideoLocalizationDAG(builder: TaskDAGBuilder, ctx: DAGBuildContext): {
    builder: TaskDAGBuilder;
    entryNode: string;
    exitNode: string;
    nodesByType: {
        mediaTranscode: string;
        audioExtract: string;
        mediaSegment: string;
        speakerDiarization: string;
        asrTranscribe: string;
        glossaryPreprocess: string;
        translations: Record<string, string>;
        humanReview: string | null;
        tts: Record<string, string>;
        durationAlign: Record<string, string>;
        lipSync: Record<string, string>;
        lipSyncQuality: Record<string, string>;
        subtitleGenerate: string[];
        subtitleBurn: string[];
        finalComposite: string;
        timelineReview: string;
        billingCalculate: string;
    };
};
