/**
 * The ONE download pipeline into a {@link ModelStore}: fetch a published file, count its
 * bytes through to a 0..1 progress, verify it, and hand the body to the store. A failed,
 * cancelled or unverified download leaves nothing behind: the store's `putStream` is
 * all-or-nothing, and a short body, or one that does not match its digest, ERRORS the stream
 * before it closes, so the store (Cache Storage included, `contentAddressedCache.ts`) never
 * commits or publishes it.
 *
 * An artifact file (`source.artifactFile`) is verified against its digest while it streams
 * (`@builderforce/model-artifact` `verifyingTransform`): the entry's own digest and algorithm
 * first, then the response's `x-artifact-sha256` / `x-artifact-digest-alg`; with no algorithm
 * anywhere the download is refused. A Hugging Face file (`source.hubFile`) is verified the same
 * way against the hub's LFS sha256 (`X-Linked-Etag`), or by size when the hub publishes none
 * (`expectedHubFileDigest`). With `options.span` the download records its
 * `own_model.download` span, `outcome` verified or failed.
 *
 * Downloads happen only when a picker asks (PRD 34 §3.4) — never from a chat turn. The
 * fetch carries no credentials: the files are public, and a credential-free cross-origin
 * request is also what a `COEP: credentialless` page may make. `fetch` is injected.
 */

import {
  createArtifactDigestVerifier,
  digestAlgSummary,
  expectedDownloadDigest,
  verifyingTransform,
  withDownloadSpan,
  type ArtifactFile,
  type DownloadSpanSink,
  type ExpectedArtifactDigest,
} from '@builderforce/model-artifact';
import { Sha256 } from '@seanhogg/builderforce-memory/retrieval';
import { downloadDigestSourceOf, type HubFile, type HubLfsLookup } from './hubLfsDigests.js';
import type { ModelStore, ModelStoreFailureSink } from './port.js';

export type ModelFetch = (input: string, init: RequestInit) => Promise<Response>;

/** What to fetch, and the size to expect when the response states none. */
export interface ModelDownloadSource {
  url: string;
  bytes: number;
  /** The artifact manifest entry the bytes must match; when given, the download is verified or refused. */
  artifactFile?: Pick<ArtifactFile, 'path' | 'bytes'> & Partial<Pick<ArtifactFile, 'sha256' | 'digestAlg'>>;
  /**
   * A Hugging Face (`hf-file`) catalog file: verified against its pinned sha256, else the hub API's LFS sha256
   * (`options.hubDigests`), else the resolve response's `X-Linked-Etag`, else by size
   * (`digestAlg: 'none'`) — `expectedHubFileDigest`.
   */
  hubFile?: HubFile;
}

/** Where a download's `own_model.download` span goes, and the journey it joins. */
export interface ModelDownloadSpan extends DownloadSpanSink {
  /** The span's `host` (`web`, `vsix`, ...). */
  host: string;
}

export interface ModelDownloadOptions {
  fetch?: ModelFetch;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
  /** Told when durable storage is refused: the download goes on, but an evicted model is the likeliest consequence. */
  onFailure?: ModelStoreFailureSink;
  span?: ModelDownloadSpan;
  /** The hub API's LFS digests (`createHubLfsLookup`), the first digest source of a `hubFile`. */
  hubDigests?: HubLfsLookup;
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
  const span = options.span;
  let expected: ExpectedArtifactDigest | undefined;
  let total = source.bytes;
  const metrics = () => ({ host: span?.host ?? '', files: 1, bytes: total, digestAlg: digestAlgSummary(expected ? [expected] : []) });
  await withDownloadSpan(span, metrics, async () => {
    const fetchImpl: ModelFetch = options.fetch ?? ((input, init) => fetch(input, init));
    await requestPersistentStorage(options.onFailure);
    const res = await fetchImpl(source.url, { credentials: 'omit', ...(options.signal ? { signal: options.signal } : {}) });
    if (!res.ok || !res.body) throw new Error(`download_failed: HTTP ${res.status}`);
    // Resolved before a byte is stored: an artifact with no digest or algorithm is refused here;
    // a hub file takes its LFS sha256 from the response (size only when it has none).
    expected = expectedDownloadDigest(await downloadDigestSourceOf(source, options.hubDigests, source.bytes), res.headers);
    // The digest entry's size before the catalog's: it is the size the digest was computed over.
    total = Number(res.headers.get('content-length')) || expected?.bytes || source.bytes;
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
    const body = expected ? counted.pipeThrough(verifyingTransform(createArtifactDigestVerifier(expected, () => new Sha256()))) : counted;
    // The body errors unless it hashes to this, so the store does not hash a gigabyte a second time.
    const sha256 = expected?.digestAlg === 'sha256' ? expected.sha256 : undefined;
    await store.putStream(key, body, { size: total, ...(sha256 ? { sha256 } : {}) });
  });
}
