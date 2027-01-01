/** The `bfi` module as a page engine sees it (PRD 34 §3.1): the wasm package's face, and the native addon's. */
import type { EngineFitReport, ExpertSizes, LocalBackend, LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import type { BfiLoadFallback } from './bfiCpuRetry';
import type { BfiLoadOptions } from './bfiKvPlan';

/** Where a mixture-of-experts model's experts are (`bfi-node` `BfiExpertsInfo`, the part a host shows): all in memory, or
 *  read from the model's file when a token needs them, through `budgetBytes` of memory. `fileBytes` is all of them. */
export type BfiExpertsInfo =
  | { memory: 'resident'; fileBytes: number }
  | { memory: 'paged'; fileBytes: number; budgetBytes: number };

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
  /** Set for a mixture-of-experts model on the CPU, by an engine that runs them. */
  experts?: BfiExpertsInfo;
}

/** `BfiEngine.contextFor`'s input: a model's attention shape plus the device. */
export interface BfiContextShape {
  layers: number;
  kvHeads: number;
  headDim: number;
  trainedContext: number;
  /** Which backend's rule (default WebGPU); `cpu` = KV of `kvDtype` (default f32), no buffer cap. */
  backend?: LocalBackend;
  /** The KV type a CPU load is asked for (`BfiLoadOptions.kvDtype`), so the prediction is that load's. */
  kvDtype?: BfiLoadOptions['kvDtype'];
  kvBudgetBytes?: number;
  f16?: boolean;
  maxStorageBufferBindingSizeBytes?: number;
}

/** A live `BfiEngine` (§3.1) — structurally typed so the wasm package is not a build dep. */
export interface BfiEngineInstance {
  /** `onProgress`'s total is `totalBytes` only without `options.modelPath`: with it, the bytes of the weights the engine
   *  reads. Show `loaded / total` of the same call, never `loaded` over the file's size. */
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
  /** What the experts of the model file at `path` take, from its header, and the context of a CPU load with `kvDtype`
   *  (default f32); null for a model without experts. A native addon only, and not in an older one. */
  expertSizes?(path: string, options?: { kvDtype?: 'f32' | 'q8_0' }): Promise<ExpertSizes | null>;
  /** The load's own memory plan of the model file at `path` (`bfi-node` `BfiEngine.fit`), from its header: the
   *  weights (a `loraAdapter` read from `dir` merged in, its F32 growth counted), the served context's K/V cache
   *  and recurrent state, the working set, a draft, and where the experts go. The CPU backend's plan (`device`):
   *  it says nothing of a GPU allocation. A native addon only, and not in one of interface 4 or older. */
  fit?(
    path: string,
    options?: Pick<BfiLoadOptions, 'kvDtype' | 'kvBudgetBytes' | 'expertMemory'> & {
      loraAdapter?: { dir: string; architecture?: string };
    },
  ): Promise<EngineFitReport>;
}

export interface BfiModule {
  /** Set by the wasm loader (`bfiLoader.ts`): its vectors are not the same as the native engine's. */
  wasm?: true;
  BfiEngine: BfiEngineStatic;
}
