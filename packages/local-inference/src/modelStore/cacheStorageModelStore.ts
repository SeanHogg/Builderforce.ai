/**
 * The Cache Storage {@link ModelStore}. Weights land in a named bucket under their key
 * (the catalog's resolve URL), so they survive reloads, are evictable by the browser like
 * any site data, and stream back out without ever being held in memory whole.
 *
 * Cache Storage `put` is all-or-nothing: a body that errors mid-way leaves nothing behind.
 * Lookups only look — no bucket is created to answer `has`, `size`, `open` or `get`.
 */

import type { ModelStore, ModelStoreEntry } from './port.js';

/** The Cache Storage bucket the page engines' own downloads live in. */
export const LOCAL_MODEL_CACHE = 'builderforce-local-models';

/** The stored size, recorded at put (a cached Response keeps headers verbatim). */
const BYTES_HEADER = 'x-builderforce-model-bytes';
const STORED_AT_HEADER = 'x-builderforce-model-stored-at';
const QUANTIZATION_HEADER = 'x-builderforce-model-quantization';
const PARAMS_HEADER = 'x-builderforce-model-params-b';

export interface CacheStorageModelStoreOptions {
  caches?: CacheStorage;
  /** The bucket to hold the weights. Default {@link LOCAL_MODEL_CACHE}. */
  bucket?: string;
}

function headersFor(meta: { size?: number; quantization?: string; paramsB?: number }): Record<string, string> {
  return {
    'content-type': 'application/octet-stream',
    [STORED_AT_HEADER]: String(Date.now()),
    ...(meta.size !== undefined ? { [BYTES_HEADER]: String(meta.size) } : {}),
    ...(meta.quantization ? { [QUANTIZATION_HEADER]: meta.quantization } : {}),
    ...(meta.paramsB !== undefined ? { [PARAMS_HEADER]: String(meta.paramsB) } : {}),
  };
}

export function createCacheStorageModelStore(options: CacheStorageModelStoreOptions = {}): ModelStore {
  const bucket = options.bucket ?? LOCAL_MODEL_CACHE;
  const storage = (): CacheStorage => {
    const caches = options.caches ?? (globalThis as { caches?: CacheStorage }).caches;
    if (!caches) throw new Error('cache_storage_unavailable');
    return caches;
  };

  /** The cached response, or undefined. Looks only — no bucket is created to answer. */
  const entry = async (key: string): Promise<Response | undefined> => {
    const caches = storage();
    if (!(await caches.has(bucket))) return undefined;
    return (await caches.open(bucket)).match(key);
  };
  const sizeOf = (res: Response): number | undefined => Number(res.headers.get(BYTES_HEADER)) || undefined;

  return {
    async get(key) {
      const res = await entry(key);
      if (!res) return undefined;
      const bytes = await res.arrayBuffer();
      const quantization = res.headers.get(QUANTIZATION_HEADER);
      const paramsB = res.headers.get(PARAMS_HEADER);
      const stored: ModelStoreEntry = {
        id: key,
        bytes,
        size: sizeOf(res) ?? bytes.byteLength,
        storedAt: Number(res.headers.get(STORED_AT_HEADER)) || 0,
        ...(quantization ? { quantization } : {}),
        ...(paramsB !== null ? { paramsB: Number(paramsB) } : {}),
      };
      return stored;
    },

    async put(key, input) {
      const cache = await storage().open(bucket);
      await cache.put(key, new Response(input.bytes.slice(0), { headers: headersFor(input) }));
    },

    async putStream(key, body, meta = {}) {
      const cache = await storage().open(bucket);
      await cache.put(key, new Response(body, { headers: headersFor(meta) }));
    },

    async open(key) {
      const res = await entry(key);
      if (!res?.body) return undefined;
      return { stream: res.body, bytes: sizeOf(res) ?? 0 };
    },

    async has(key) {
      return (await entry(key)) !== undefined;
    },

    async size(key) {
      const res = await entry(key);
      return res ? sizeOf(res) : undefined;
    },

    async delete(key) {
      const caches = storage();
      if (!(await caches.has(bucket))) return;
      await (await caches.open(bucket)).delete(key);
    },

    async keys() {
      const caches = storage();
      if (!(await caches.has(bucket))) return [];
      return (await (await caches.open(bucket)).keys()).map((request) => request.url);
    },
  };
}
