/**
 * The ONE download pipeline into a {@link ModelStore}: fetch a published file, count its
 * bytes through to a 0..1 progress, hand the body to the store, and verify the count.
 * A failed or cancelled download leaves nothing behind (the store's `putStream` is
 * all-or-nothing; a short body fails before commit).
 *
 * Downloads happen only when a picker asks (PRD 34 §3.4) — never from a chat turn. The
 * fetch carries no credentials: the files are public, and a credential-free cross-origin
 * request is also what a `COEP: credentialless` page may make. `fetch` is injected.
 */

import type { ModelStore, ModelStoreFailureSink } from './port.js';

export type ModelFetch = (input: string, init: RequestInit) => Promise<Response>;

/** What to fetch, and the size to expect when the response states none. */
export interface ModelDownloadSource {
  url: string;
  bytes: number;
}

export interface ModelDownloadOptions {
  fetch?: ModelFetch;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
  /** Told when durable storage is refused: the download goes on, but an evicted model is the likeliest consequence. */
  onFailure?: ModelStoreFailureSink;
}

/** Ask once for durable storage so a gigabyte is not the first thing evicted. A refusal does not stop the download. */
async function requestPersistentStorage(onFailure: ModelStoreFailureSink | undefined): Promise<void> {
  await (globalThis as { navigator?: { storage?: { persist?(): Promise<boolean> } } }).navigator?.storage
    ?.persist?.()
    .catch((e: unknown) => onFailure?.('persist', e));
}

export async function downloadModel(
  store: ModelStore,
  key: string,
  source: ModelDownloadSource,
  options: ModelDownloadOptions = {},
): Promise<void> {
  const fetchImpl: ModelFetch = options.fetch ?? ((input, init) => fetch(input, init));
  await requestPersistentStorage(options.onFailure);
  const res = await fetchImpl(source.url, { credentials: 'omit', ...(options.signal ? { signal: options.signal } : {}) });
  if (!res.ok || !res.body) throw new Error(`download_failed: HTTP ${res.status}`);
  const total = Number(res.headers.get('content-length')) || source.bytes;
  let loaded = 0;
  const counted = res.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        loaded += chunk.byteLength;
        if (loaded > total) throw new Error(`download_incomplete: ${loaded} of ${total} bytes`);
        options.onProgress?.(Math.min(1, loaded / total));
        controller.enqueue(chunk);
      },
      flush() {
        if (loaded !== total) throw new Error(`download_incomplete: ${loaded} of ${total} bytes`);
      },
    }),
  );
  await store.putStream(key, counted, { size: total });
}
