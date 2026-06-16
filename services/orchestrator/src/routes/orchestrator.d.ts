import { Router } from 'express';
import type { DAGEngine, TaskStateMachine, MediaProcessor, ASRProvider, TranslatorProvider, TTSProvider, LipSyncProvider } from '@videoloc/common';
import type { TaskRepository } from '../repository/task-repo';
export declare function createOrchestratorRoutes(engine: DAGEngine, stateMachine: TaskStateMachine, repository: TaskRepository, mediaProcessor: MediaProcessor, asrProvider: ASRProvider, translatorProvider: TranslatorProvider, ttsProvider: TTSProvider, lipSyncProvider: LipSyncProvider): Router;
