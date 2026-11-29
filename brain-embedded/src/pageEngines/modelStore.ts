/**
 * THE local model store — the ONE API the picker drives for every on-device model a page
 * engine can run.
 *
 * The OWNER is `@seanhogg/builderforce-local-inference` (`modelStore/localModelStore`): the
 * facade, its row states, the download bookkeeping and the deferred wrapper live there once.
 * This module keeps only what is bound to this host — page-engine failure reporting, and the
 * browser's built-in model behind the owner's `BuiltInModelsPort` — and re-exports the
 * owner's names so brain-ui, the frontend and the editor keep importing them from here.
 * The WebLLM cache implementation behind the owner's `EngineModelCache` port stays with the
 * WebLLM engine (`webllmEngine.ts`).
 */

import {
  createLocalModelStore as createOwnedLocalModelStore,
  type BuiltInModelsPort,
  type LocalModelStore,
  type LocalModelStoreOptions as OwnedLocalModelStoreOptions,
} from '@seanhogg/builderforce-local-inference/model-store';
import type { BuiltInModels } from '../builtInAi/builtInModels';
import { reportPageEngineFailure } from './engineFailure';
import type { PageEngine } from './types';

export {
  deferredLocalModelStore,
  type BuiltInModelEntry,
  type EngineModelCache,
  type LocalModelRow,
  type LocalModelState,
  type LocalModelStore,
} from '@seanhogg/builderforce-local-inference/model-store';

export interface LocalModelStoreOptions
  extends Omit<OwnedLocalModelStoreOptions, 'builtIn' | 'engines' | 'onFailure'> {
  /** Engines whose probes a download or removal invalidates. */
  engines?: readonly Pick<PageEngine, 'invalidate'>[];
  /** The browser's own model (PRD 42 · A2); absent = this host has none. */
  builtIn?: BuiltInModels;
}

/** The built-in-models adapter behind the owner's {@link BuiltInModelsPort}. */
const builtInPort = (builtIn: BuiltInModels): BuiltInModelsPort => ({
  entry: () => builtIn.entry(),
  download: (onProgress, signal) => builtIn.download(onProgress, signal),
});

export function createLocalModelStore({ builtIn, ...options }: LocalModelStoreOptions): LocalModelStore {
  return createOwnedLocalModelStore({
    ...options,
    ...(builtIn ? { builtIn: builtInPort(builtIn) } : {}),
    onFailure: (runtime, stage, error) => reportPageEngineFailure(runtime, stage, error),
  });
}
