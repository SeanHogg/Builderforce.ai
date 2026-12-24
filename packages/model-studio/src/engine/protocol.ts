/**
 * Browser LoRA training — the shared contract between the panel-side client
 * ({@link ./browserLoRATrainer}) and the training Web Worker
 * ({@link ./training.worker}). Everything here is structured-clone safe: plain
 * data plus ArrayBuffers, which are TRANSFERRED across the boundary (never
 * SharedArrayBuffer). PRD 22 §3.2 / PRD 31 §W9 phase 7.
 */

import type { BPETokenizer, EvermindLMConfig } from '@seanhogg/builderforce-memory-engine';
import type { BrowserTrainMethod } from './browserRungs';

export interface LoRAConfig {
  rank: number;
  alpha: number;
  targetModules: string[];
}

export interface TrainingParams {
  epochs: number;
  batchSize: number;
  learningRate: number;
  gradientAccumulationSteps: number;
  precision: 'float16' | 'int8';
  loraConfig: LoRAConfig;
  /** The rung (`BROWSER_RUNGS`): which data it reads and which weights it trains. Default `lora`. */
  method?: BrowserTrainMethod;
}

/**
 * What the worker MEASURED over one run (docs/specs/own-model.md §4a, `own_model.train`).
 * A field that could not be measured is absent, never invented.
 */
export interface TrainRunMetrics {
  /** Optimizer steps taken. */
  steps: number;
  /** Epochs fully completed. */
  epochs: number;
  /** Tokens of the tokenized sequences actually trained. */
  tokens: number;
  tokensPerSec: number;
  /** Wall time of the run, `performance.now()` around it. */
  wallMs: number;
  /** Peak sampled JS heap when the context exposes it, else the engine tensors this run allocated. */
  peakMemoryBytes?: number;
  /** Mean loss of the last completed epoch. */
  finalLoss?: number;
  cancelled: boolean;
}

/** One point of the loss curve — emitted once per epoch. */
export interface TrainingStep {
  epoch: number;
  step: number;
  loss: number;
  learningRate: number;
}

/** Live progress — emitted per optimizer step, throttled by the worker. */
export interface TrainingProgress {
  epoch: number;
  /** Optimizer steps taken so far, across epochs. */
  step: number;
  /** Mean loss over the current epoch so far. */
  loss: number;
  tokensPerSecond: number;
}

export type TrainingDataMode = 'local-only' | 'workspace';

/** What every trained artifact carries: the merged runtime package and its tokenizer. */
interface TrainedArtifactCommon {
  filename: string;
  trainableParams: number;
  baseParams: number;
  /** Merged, self-contained runtime package used by the canonical publish route. */
  evermindPackage: ArrayBuffer;
  tokenizer: { vocab: Record<string, number>; merges: string[] };
}

/** The adapter rung: a PEFT safetensors LoRA adapter, plus its merge into the runtime package. */
export interface BrowserLoRAArtifact extends TrainedArtifactCommon {
  rung: 'lora';
  bytes: ArrayBuffer;
  format: 'safetensors';
  adapterBytes: number;
  baseBytes: number;
}

/** The all-weights rungs (`cpt`, `full`): there is no adapter, only the trained `.evermind` package. */
export interface BrowserMergedArtifact extends TrainedArtifactCommon {
  rung: Exclude<BrowserTrainMethod, 'lora'>;
  format: 'evermind';
}

export type BrowserTrainedArtifact = BrowserLoRAArtifact | BrowserMergedArtifact;

export type TokenizerSpec = Parameters<BPETokenizer['loadHuggingFace']>[0];

/** What the worker needs to run one fine-tune. The corpus is already resolved to text. */
export interface EngineTrainingRequest {
  modelId: string;
  params: TrainingParams;
  examples: string[];
  /** Optional portable Evermind base checkpoint (transferred — send a copy you can lose). */
  baseCheckpoint?: ArrayBuffer;
  /** Tokenizer paired with baseCheckpoint. A corpus tokenizer is learned when omitted. */
  tokenizerSpec?: TokenizerSpec;
  modelConfig?: Omit<EvermindLMConfig, 'vocabSize'>;
}

export type TrainingDevice = 'webgpu' | 'cpu';

export type TrainingWorkerRequest =
  | { type: 'init' }
  | { type: 'train'; request: EngineTrainingRequest }
  /** Stop at the next sequence boundary, release the GPU, then acknowledge. */
  | { type: 'cancel' };

export type TrainingWorkerResponse =
  | { type: 'ready'; device: TrainingDevice; detail: string }
  | { type: 'log'; message: string }
  | { type: 'progress'; progress: TrainingProgress }
  | { type: 'epoch'; step: TrainingStep }
  | { type: 'artifact'; artifact: BrowserTrainedArtifact; metrics?: TrainRunMetrics }
  | { type: 'cancelled'; metrics?: TrainRunMetrics }
  /** `code` is a StudioError code when the failure is one the person is told about (rendered by the host's catalogs). */
  | { type: 'error'; message: string; code?: string; metrics?: TrainRunMetrics }
  /** The worker released every engine resource; the client may terminate it. */
  | { type: 'closed' };

const BROWSER_LORA_MAX_PARAMS = 20e6;
/** The in-browser limit, in millions of parameters, as the Studio states it. */
export const BROWSER_TRAINING_LIMIT_MILLIONS = BROWSER_LORA_MAX_PARAMS / 1e6;

export function canTrainInBrowser(maxParams: number): boolean {
  return maxParams <= BROWSER_LORA_MAX_PARAMS;
}

/** The buffers a response carries, so the sender can transfer instead of copy. */
export function transferablesOf(message: TrainingWorkerResponse | TrainingWorkerRequest): ArrayBuffer[] {
  if (message.type === 'artifact') {
    const { artifact } = message;
    return artifact.rung === 'lora' ? [artifact.bytes, artifact.evermindPackage] : [artifact.evermindPackage];
  }
  if (message.type === 'train' && message.request.baseCheckpoint) return [message.request.baseCheckpoint];
  return [];
}
