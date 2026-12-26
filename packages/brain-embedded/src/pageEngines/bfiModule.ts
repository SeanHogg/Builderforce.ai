/** The `bfi` module as a page engine sees it (PRD 34 §3.1): the wasm package's face, and the native addon's. */
import type { LocalBackend, LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import type { BfiLoadFallback } from './bfiCpuRetry';
import type { BfiLoadOptions } from './bfiKvPlan';

/** `bfi-web`'s model summary (§3.1). */
export interface BfiModelInfo {
  arch: string;
  /** The backend the engine runs on. */
  backend?: LocalBackend;
  /** The context the load actually allocated (≤ the trained window). */
  contextTokens: number;
  vocab: number;
  params: number;
  kvF16?: boolean;
  /** Set when an engine opened on `auto` could not use the GPU for this model and took the CPU. */
  fallback?: BfiLoadFallback;
}

/** `BfiEngine.contextFor`'s input: a model's attention shape plus the device. */
export interface BfiContextShape {
  layers: number;
  kvHeads: number;
  headDim: number;
  trainedContext: number;
  /** Which backend's rule (default WebGPU); `cpu` = f32 KV, no buffer cap. */
  backend?: LocalBackend;
  kvBudgetBytes?: number;
  f16?: boolean;
  maxStorageBufferBindingSizeBytes?: number;
}

/** A live `BfiEngine` (§3.1) — structurally typed so the wasm package is not a build dep. */
export interface BfiEngineInstance {
  load(
    chunks: ReadableStream<Uint8Array>,
    totalBytes: number,
    onProgress?: (loaded: number, total: number) => void,
    options?: BfiLoadOptions,
  ): Promise<BfiModelInfo>;
  chat(requestJson: string, onChunk: (chunkJson: string) => void, signal?: AbortSignal): Promise<string>;
  unload(): void;
  /** Native (`@seanhogg/bfi-node`) only: stop the engine's thread and free its model. A
   *  wasm engine dies with its worker; a native one lives in the process, so a trap must
   *  end it explicitly. */
  dispose?(): void;
}

/** The `BfiEngine` class's statics (§3.1). */
export interface BfiEngineStatic {
  /** `auto` (default) = WebGPU when an adapter exists, else the CPU. */
  create(options?: { backend?: LocalBackend | 'auto' }): Promise<BfiEngineInstance>;
  support(): Promise<LocalDeviceSupport>;
  /** The context a load will serve on this shape and device (pure; 0 on a bad shape). */
  contextFor(shape: BfiContextShape): number;
}

export interface BfiModule {
  /** Set by the wasm loader (`bfiLoader.ts`): its vectors are not the same as the native engine's. */
  wasm?: true;
  BfiEngine: BfiEngineStatic;
}
