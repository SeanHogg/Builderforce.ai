/**
 * The contract of THE local model store — the ONE API a picker drives for every on-device
 * model, whichever engine and whichever cache holds it. The implementation is
 * `localModelStore.ts`; hosts bind the backends it is handed.
 */

import type { LocalBackend, LocalDeviceSupport, LocalModelUnfit } from '../fit.js';
import type { LocalCatalogModel } from '../catalog.js';
import type { LocalModel } from '../localModel.js';
import type { LocalRuntimeId } from '../runtimes.js';
import type { HfModelStore } from './hfModelStore.js';

export type LocalModelState = 'absent' | 'downloading' | 'ready' | 'unsupported';

export type LocalModelRow = LocalCatalogModel & {
  state: LocalModelState;
  /** Where it runs on this device (the fit's choice), when it can: `webgpu` or the
   *  engine's `cpu`. The picker labels `bfi` rows by it. */
  backend?: LocalBackend;
  /** The fit's `readsFromDisk`: it runs here by reading a part of the model from disk while it answers, so slower.
   *  `unknown`: it is larger than the memory, and only its file says whether it runs. */
  readsFromDisk?: true | 'unknown';
  /** 0..1 while `downloading`. */
  progress?: number;
  /** Why it is `unsupported`: a fit code, or `engine_unavailable` when this host does not
   *  carry the engine. */
  reason?: LocalModelUnfit | 'engine_unavailable';
  /** An `unsupported` row whose bytes are still cached here — listed, and removable. */
  downloaded?: boolean;
};

export interface LocalModelStore {
  listLocalModels(): Promise<LocalModelRow[]>;
  /** Start (or join) a download. Rejects with the failure; the row returns to `absent`. */
  download(ref: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
  remove(ref: string): Promise<void>;
  /** Notified on every state or progress change; returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

/**
 * A backend that holds models by the engine's OWN id (WebLLM's cache: the engine library
 * owns the bytes, so the store only asks it). The library-specific implementation stays
 * with the host that carries the library.
 */
export interface EngineModelCache {
  has(modelId: string): Promise<boolean>;
  /** Fetch the weights into the engine's cache (by loading the model), reporting 0..1. */
  download(modelId: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
  remove(modelId: string): Promise<void>;
}

/** The browser's built-in model as a picker row, in the browser prober's state. */
export interface BuiltInModelEntry {
  row: LocalCatalogModel;
  state: NonNullable<LocalModel['state']>;
}

export interface BuiltInModelsPort {
  /** This browser's built-in model row with its state, or null when it has none. */
  entry(): Promise<BuiltInModelEntry | null>;
  /** Download it (inside a user activation). Rejects on refusal or abort. */
  download(onProgress: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
}

export interface LocalModelStoreOptions {
  /** The `hf-file` backend (Bonsai on `bfi`). */
  hf?: HfModelStore;
  /** The WebLLM backend (an engine-owned cache). */
  webllm?: EngineModelCache;
  /** Each engine's device support — a runtime absent here is `engine_unavailable`. Never
   *  rejects: a failure reads as an unsupported record carrying its reason. */
  support: Partial<Record<LocalRuntimeId, () => Promise<LocalDeviceSupport>>>;
  /** Engines whose probes a download or removal invalidates. */
  engines?: readonly { invalidate(): void }[];
  catalog?: readonly LocalCatalogModel[];
  /** The browser's own model (PRD 42 · A2): listed beside the catalog from the browser
   *  prober's `state`, downloaded through this same store. Absent = this host has none. */
  builtIn?: BuiltInModelsPort;
  /** Told of a cache lookup that read as "not there" — a catch reports, never just skips. */
  onFailure?: (runtime: LocalRuntimeId, stage: 'cache_lookup', error: unknown) => void;
}
