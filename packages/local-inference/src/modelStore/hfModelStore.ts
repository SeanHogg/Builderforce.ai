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
import { hubFileOf, type HubLfsLookup } from './hubLfsDigests.js';
import type { ModelStore, ModelStoreFailureSink } from './port.js';

/** Where a published file is fetched from (Hugging Face redirects to its CDN), at `revision` when the row pins one. */
export function hfResolveUrl(repo: string, file: string, revision = 'main'): string {
  return `https://huggingface.co/${repo}/resolve/${revision}/${file}`;
}

export type HfFetch = ModelFetch;

export interface HfModelStore {
  status(ref: string): Promise<'absent' | 'ready'>;
  /** Stream the file into the store, reporting 0..1. A failed or cancelled download
   *  leaves nothing behind. */
  download(ref: string, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
  remove(ref: string): Promise<void>;
  /** The stored file as a byte stream plus its size — what `BfiEngine.load` takes. A tenant
   *  LoRA adapter row opens its BASE's file as `stream`/`bytes` and the adapter as `loraAdapter`
   *  (the host's file store, `adapterOpen.ts`); a store that serves no adapter rows never sets it. */
  open(ref: string): Promise<HfOpenedModel>;
}

/** A LoRA adapter as `BfiEngine.load`'s `loraAdapter` option takes it (bfi-node / bfi-web `BfiLoraAdapter`). */
export interface HfLoraAdapterSource {
  /** `adapter_model.safetensors`; the engine reads it BEFORE the primary GGUF. */
  chunks: ReadableStream<Uint8Array>;
  totalBytes: number;
  /** The parsed `adapter_config.json`. */
  config: Record<string, unknown>;
  /** The architecture the adapter was trained for, checked by the engine against the GGUF. */
  architecture?: string;
}

/** What {@link HfModelStore.open} answers. */
export interface HfOpenedModel {
  stream: ReadableStream<Uint8Array>;
  bytes: number;
  /** The absolute path of the file `stream` reads (an adapter row's: its base's), from a store that keeps files. Only an
   *  engine in the same machine's process can use it: it never goes to a webview or a page. */
  path?: string;
  loraAdapter?: HfLoraAdapterSource;
}

export interface HfModelStoreOptions {
  /** The store holding the weights. Default: Cache Storage over `caches`. */
  store?: ModelStore;
  /** Used only when no `store` is given. */
  caches?: CacheStorage;
  fetch?: HfFetch;
  /**
   * The hub API's LFS digests (`createHubLfsLookup`): each download's first digest source.
   * Absent ⇒ the resolve response's `X-Linked-Etag`, else a size check.
   */
  hubDigests?: HubLfsLookup;
  /** Told of a lookup that read as a miss and of a refused durable-storage request. */
  onFailure?: ModelStoreFailureSink;
}

type HfRow = LocalCatalogModel & { source: Extract<LocalCatalogModel['source'], { kind: 'hf-file' }> };

/** The catalog row for an `hf-file` model, or a thrown `unknown_model`. */
function hfRow(ref: string): HfRow {
  const row = localCatalogModel(ref);
  if (!row || row.source.kind !== 'hf-file') throw new Error(`unknown_model: ${ref}`);
  return row as HfRow;
}

/** The key a file is stored under: never the pinned revision's URL, so a copy stored before the pin is still found. */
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
      const { bytes, source } = hfRow(ref);
      await downloadModel(
        store,
        urlOf(ref),
        { url: hfResolveUrl(source.repo, source.file, source.pin?.revision), bytes, hubFile: hubFileOf(source) },
        {
          ...(options.fetch ? { fetch: options.fetch } : {}),
          ...(options.hubDigests ? { hubDigests: options.hubDigests } : {}),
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
