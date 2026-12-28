import type { ContainerTrainingRequest, ContainerResult } from '../engine/containerTypes';
/**
 * Every engine the Studio drives, constructed by the HOST (MAINT-G042: no presentation `new`s an
 * engine). The web creates the training worker with `new Worker(new URL(...))`; the VS Code webview
 * wraps the same bundled worker in its same-origin `blob:` module (`resourceModuleWorker`), the
 * wrapper `bfiWorker` already uses. The structural types below are the slice the Studio calls.
 */

/** The browser LoRA training worker (`engine/training.worker.ts`), one per run. */
export type TrainingWorkerFactory = () => Worker;

/** The project's Mamba state engine (memory training). */
export interface MambaMemoryEngine {
  init(): Promise<void>;
  loadFromIndexedDB(): Promise<unknown>;
  trainMemory(sequences: string[], onProgress?: (index: number, total: number) => void): Promise<unknown>;
  save(): Promise<unknown>;
  getSnapshot(): { step: number; channels: number };
  dispose(): void;
}

export interface MambaModelConfig {
  dModel: number;
  numLayers: number;
  dState: number;
  dConv: number;
  expand: number;
  wsla: boolean;
}

/** Full-model Mamba training on the memory engine. */
export interface MambaModelTrainer {
  isReady(): boolean;
  failureReason(): string | null | undefined;
  train(text: string, options: { learningRate: number; epochs: number; wsla: boolean; onEpochEnd?: (epoch: number, loss: number) => void }): Promise<number[]>;
  dispose(): void;
}

/** The on-device train-and-score benchmark (the memory engine's `trainAndBenchmark`). */
export type OnDeviceBenchmark = (corpus: string, options: { epochs?: number }) => Promise<unknown>;

export interface StudioEngines {
  trainingWorker: TrainingWorkerFactory;
  runContainerTraining?(request: ContainerTrainingRequest, base: ArrayBuffer | undefined, signal: AbortSignal): Promise<ContainerResult>;
  mambaMemory(projectId: string | number): Promise<MambaMemoryEngine>;
  mambaModel(config: MambaModelConfig): Promise<MambaModelTrainer>;
  benchmark: OnDeviceBenchmark;
}
