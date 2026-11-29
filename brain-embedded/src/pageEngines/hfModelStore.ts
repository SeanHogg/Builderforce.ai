/**
 * The download manager for catalog models published as ONE Hugging Face file (the
 * `hf-file` source — the Bonsai GGUFs the `bfi` engine loads).
 *
 * The OWNER is `@seanhogg/builderforce-local-inference` (`modelStore/hfModelStore`): the
 * store, its Cache Storage adapter and the download pipeline live there once. This module
 * only binds the page engines' failure sink — a lookup that read as a miss or a refused
 * durable-storage request is reported as a `bfi` engine failure — and re-exports the
 * owner's names so brain-ui, the frontend and the editor keep importing them from here.
 */

import {
  createHfModelStore as createOwnedHfModelStore,
  type HfModelStore,
  type HfModelStoreOptions as OwnedHfModelStoreOptions,
} from '@seanhogg/builderforce-local-inference/model-store';
import { reportPageEngineFailure } from './engineFailure';

export { LOCAL_MODEL_CACHE, hfResolveUrl, type HfFetch, type HfModelStore } from '@seanhogg/builderforce-local-inference/model-store';

/** The owner's options minus the failure sink, which this module wires. */
export type HfModelStoreOptions = Omit<OwnedHfModelStoreOptions, 'onFailure'>;

export function createHfModelStore(options: HfModelStoreOptions = {}): HfModelStore {
  return createOwnedHfModelStore({
    ...options,
    onFailure: (stage, error) => reportPageEngineFailure('bfi', stage, error),
  });
}
