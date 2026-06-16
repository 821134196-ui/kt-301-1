"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.StubTTSProvider = exports.TTSProvider = void 0;
exports.adjustTTSDuration = adjustTTSDuration;
class TTSProvider {
}
exports.TTSProvider = TTSProvider;
function adjustTTSDuration(originalDuration, targetDuration, maxStretchRatio = 1.4, maxShrinkRatio = 0.7) {
    if (targetDuration <= 0) {
        return { adjustedDuration: originalDuration, stretchRatio: 1, overflow: false };
    }
    const rawRatio = originalDuration / targetDuration;
    let adjustedDuration = targetDuration;
    let stretchRatio = rawRatio;
    let overflow = false;
    if (rawRatio > maxStretchRatio) {
        adjustedDuration = originalDuration / maxStretchRatio;
        stretchRatio = maxStretchRatio;
        overflow = true;
    }
    else if (rawRatio < maxShrinkRatio) {
        adjustedDuration = originalDuration / maxShrinkRatio;
        stretchRatio = maxShrinkRatio;
        overflow = true;
    }
    return {
        adjustedDuration,
        stretchRatio: originalDuration / adjustedDuration,
        overflow,
    };
}
class StubTTSProvider extends TTSProvider {
    providerId = 'stub-tts';
    providerName = 'Stub TTS Provider';
    config = {
        providerId: 'stub-tts',
        providerName: 'Stub TTS',
        type: 'tts',
        enabled: true,
        priority: 100,
        supportedLanguages: ['zh-CN', 'en-US', 'ja-JP', 'ko-KR'],
        supportedVoices: [
            { voiceId: 'zh-female-1', name: 'Xiaoyi', language: 'zh-CN', gender: 'female', styles: ['neutral', 'happy', 'sad'] },
            { voiceId: 'zh-male-1', name: 'Yunxi', language: 'zh-CN', gender: 'male', styles: ['neutral', 'serious'] },
            { voiceId: 'en-female-1', name: 'Jenny', language: 'en-US', gender: 'female', styles: ['neutral', 'friendly'] },
            { voiceId: 'en-male-1', name: 'Guy', language: 'en-US', gender: 'male', styles: ['neutral', 'professional'] },
            { voiceId: 'ja-female-1', name: 'Nanami', language: 'ja-JP', gender: 'female' },
            { voiceId: 'ko-female-1', name: 'Sunhi', language: 'ko-KR', gender: 'female' },
        ],
        emotionSupport: true,
        speedControl: { min: 0.5, max: 2.0, step: 0.1 },
        pitchControl: { min: -12, max: 12, step: 1 },
        sampleRates: [16000, 22050, 44100],
    };
    charDurationMap = {
        'zh-CN': 180,
        'zh-TW': 180,
        'en-US': 75,
        'en-GB': 75,
        'ja-JP': 150,
        'ko-KR': 140,
        'fr-FR': 80,
        'de-DE': 80,
        'es-ES': 80,
    };
    async synthesize(taskId, segments, options) {
        const results = [];
        const metrics = [];
        let totalDurationMs = 0;
        let totalCharacters = 0;
        for (const seg of segments) {
            const callStart = Date.now();
            const baseDuration = this.estimateTextDuration(seg.text, seg.language);
            const speedFactor = options?.speed ?? 1;
            const originalDurationMs = Math.round(baseDuration / speedFactor);
            const targetDuration = seg.endTimeMs - seg.startTimeMs;
            const adjustment = adjustTTSDuration(originalDurationMs, targetDuration, options?.maxStretchRatio);
            const voiceId = options?.voiceId ?? this.getDefaultVoice(seg.language);
            const outputFormat = options?.outputFormat ?? 'mp3';
            results.push({
                id: `tts_${seg.segmentId}_${seg.language}`,
                translationResultId: seg.translationResultId ?? '',
                segmentId: seg.segmentId,
                text: seg.text,
                language: seg.language,
                speakerId: options?.speakerId,
                voiceId,
                audioUrl: `stub://tts/${taskId}/${seg.segmentId}_${seg.language}.${outputFormat}`,
                format: outputFormat,
                sampleRate: options?.sampleRate ?? 22050,
                channels: options?.channels ?? 1,
                originalDurationMs,
                targetDurationMs: adjustment.adjustedDuration,
                stretchRatio: adjustment.stretchRatio,
                emotion: options?.emotion,
                speed: speedFactor,
                pitch: options?.pitch ?? 0,
                startTimeMs: seg.startTimeMs,
                endTimeMs: seg.startTimeMs + adjustment.adjustedDuration,
                provider: this.providerId,
            });
            totalDurationMs += adjustment.adjustedDuration;
            totalCharacters += seg.text.length;
            metrics.push({
                providerId: this.providerId,
                taskId,
                startTime: new Date(callStart),
                endTime: new Date(callStart + 50),
                durationMs: 50,
                characters: seg.text.length,
                secondsOfAudio: adjustment.adjustedDuration / 1000,
                success: true,
                retryCount: 0,
            });
        }
        return {
            segments: results,
            metrics,
            totalDurationMs,
        };
    }
    async synthesizeSingle(taskId, text, language, options) {
        const baseDuration = this.estimateTextDuration(text, language);
        const speedFactor = options?.speed ?? 1;
        const durationMs = Math.round(baseDuration / speedFactor);
        const outputFormat = options?.outputFormat ?? 'mp3';
        return {
            audioUrl: `stub://tts/${taskId}/single_${Date.now()}.${outputFormat}`,
            durationMs,
            sampleRate: options?.sampleRate ?? 22050,
            format: outputFormat,
        };
    }
    async listVoices(language) {
        const voices = this.config.supportedVoices;
        return language ? voices.filter(v => v.language === language) : voices;
    }
    async getVoice(voiceId) {
        const voice = this.config.supportedVoices.find(v => v.voiceId === voiceId);
        return voice ?? null;
    }
    async estimateDuration(text, language, options) {
        const base = this.estimateTextDuration(text, language);
        const speedFactor = options?.speed ?? 1;
        return Math.round(base / speedFactor);
    }
    async checkHealth() {
        return { healthy: true, latencyMs: 15 };
    }
    async estimateCost(characters, _language, _voiceId) {
        return characters / 1000000 * 16;
    }
    estimateTextDuration(text, language) {
        const perChar = this.charDurationMap[language] ?? 80;
        const effectiveChars = language.startsWith('zh') || language.startsWith('ja') || language.startsWith('ko')
            ? text.replace(/[\s，。、！？（）、,.!?()]/g, '').length
            : text.split(/\s+/).filter(Boolean).length * 5;
        return effectiveChars * perChar;
    }
    getDefaultVoice(language) {
        const voice = this.config.supportedVoices.find(v => v.language === language);
        return voice?.voiceId ?? 'en-female-1';
    }
}
exports.StubTTSProvider = StubTTSProvider;
//# sourceMappingURL=tts-provider.js.map