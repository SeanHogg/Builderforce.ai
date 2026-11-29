/**
 * The catalog-keyed VIEW of a {@link ModelStore} for models published as ONE Hugging Face
 * file (the `hf-file` source — the Bonsai GGUFs the `bfi` engine loads): a picker speaks
 * `ref`s, the store speaks keys, and this maps one to the other (the key is the resolve
 * URL). {@link HfModelStore} is the shape every host's store satisfies — the editor's file
 * cache implements it directly over Node's `fs`.
 */

import { localCatalogModel, type LocalCatalogModel } from '../catalog.js';
import { downloadModel, type ModelFetch } from './download.js';
import { createCacheStorageModelStore } from './cacheStorageModelStore.js';
import type { ModelStore, ModelStoreFailureSink } from './port.js';

/** Where a published file is fetched from (Hugging Face redirects to its CDN). */
export function hfResolveUrl(repo: string, file: string): string {
  return `https://huggingface.co/${repo}/resolve/main/${file}`;
}

export type HfFetch = ModelFetch;

export interface HfModelStore {
  status(ref: string): Promise<'absent' | 'ready'>;
  /** Stream the file into the store, reporting 0..1. A failed or cancelled download
   *  leaves nothing behind. */
  download(ref: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
  remove(ref: string): Promise<void>;
  /** The stored file as a byte stream plus its size — what `BfiEngine.load` takes. */
  open(ref: string): Promise<{ stream: ReadableStream<Uint8Array>; bytes: number }>;
}

export interface HfModelStoreOptions {
  /** The store holding the weights. Default: Cache Storage over `caches`. */
  store?: ModelStore;
  /** Used only when no `store` is given. */
  caches?: CacheStorage;
  fetch?: HfFetch;
  /** Told of a lookup that read as a miss and of a refused durable-storage request. */
  onFailure?: ModelStoreFailureSink;
}

type HfRow = LocalCatalogModel & { source: { kind: 'hf-file'; repo: string; file: string } };

/** The catalog row for an `hf-file` model, or a thrown `unknown_model`. */
function hfRow(ref: string): HfRow {
  const row = localCatalogModel(ref);
  if (!row || row.source.kind !== 'hf-file') throw new Error(`unknown_model: ${ref}`);
  return row as HfRow;
}

const urlOf = (ref: string): string => {
  const { source } = hfRow(ref);
  return hfResolveUrl(source.repo, source.file);
};

export function createHfModelStore(options: HfModelStoreOptions = {}): HfModelStore {
  const store = options.store ?? createCacheStorageModelStore(options.caches ? { caches: options.caches } : {});

  return {
    async status(ref) {
      try {
        return (await store.has(urlOf(ref))) ? 'ready' : 'absent';
      } catch (e) {
        options.onFailure?.('cache_lookup', e);
        return 'absent';
      }
    },

    async download(ref, onProgress, signal) {
      await downloadModel(
        store,
        urlOf(ref),
        { url: urlOf(ref), bytes: hfRow(ref).bytes },
        {
          ...(options.fetch ? { fetch: options.fetch } : {}),
          ...(onProgress ? { onProgress } : {}),
          ...(signal ? { signal } : {}),
          ...(options.onFailure ? { onFailure: options.onFailure } : {}),
        },
      );
    },

    async remove(ref) {
      await store.delete(urlOf(ref));
    },

    async open(ref) {
      const opened = await store.open(urlOf(ref));
      if (!opened) throw new Error(`model_not_downloaded: ${ref}`);
      return { stream: opened.stream, bytes: opened.bytes || hfRow(ref).bytes };
    },
  };
}
