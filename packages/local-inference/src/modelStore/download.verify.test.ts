import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ARTIFACT_DIGEST_ALG_HEADER, ARTIFACT_SHA256_HEADER, type OwnModelSpan } from '@builderforce/model-artifact';
import { FakeCacheStorage } from '../testing/fakeCacheStorage.js';
import { createCacheStorageModelStore } from './cacheStorageModelStore.js';
import { downloadModel } from './download.js';
import { createMemoryModelStore } from './memoryModelStore.js';

/**
 * An ARTIFACT file through the ONE download pipeline: verified against its digest while it
 * streams, committed only when it matches, refused when its algorithm is unknown, and recorded as
 * an `own_model.download` span either way.
 */
const WEIGHTS = 'WEIGHTS';
const SHA = createHash('sha256').update(WEIGHTS).digest('hex');
const FILE = { path: 'model.gguf', bytes: WEIGHTS.length };

const answer = (text: string, headers: Record<string, string> = {}) => async () =>
  new Response(text, { headers: { 'content-length': String(text.length), ...headers } });

const span = (spans: OwnModelSpan[]) => ({ traceId: 't'.repeat(32), host: 'web', post: (s: OwnModelSpan) => spans.push(s), clock: () => 0 });

describe('downloadModel — artifact digest', () => {
  it('regression: a matching artifact file is stored and its span is verified', async () => {
    const store = createMemoryModelStore();
    const spans: OwnModelSpan[] = [];
    const fetch = answer(WEIGHTS, { [ARTIFACT_SHA256_HEADER]: SHA, [ARTIFACT_DIGEST_ALG_HEADER]: 'sha256' });
    await downloadModel(store, 'm', { url: 'https://x/m', bytes: FILE.bytes, artifactFile: FILE }, { fetch, span: span(spans) });
    expect(await store.size('m')).toBe(FILE.bytes);
    expect(spans).toHaveLength(1);
    expect(spans[0]).toMatchObject({ kind: 'own_model.download', attributes: { host: 'web', files: 1, bytes: 7, digestAlg: 'sha256', outcome: 'verified' } });
  });

  it('regression: a mismatching file is never committed, throws artifact_digest_mismatch and emits a failed span', async () => {
    const store = createMemoryModelStore();
    const spans: OwnModelSpan[] = [];
    const fetch = answer('WEIRDOS', { [ARTIFACT_DIGEST_ALG_HEADER]: 'sha256' });
    const source = { url: 'https://x/m', bytes: FILE.bytes, artifactFile: { ...FILE, sha256: SHA } };
    await expect(downloadModel(store, 'm', source, { fetch, span: span(spans) })).rejects.toMatchObject({ code: 'artifact_digest_mismatch' });
    expect(await store.has('m')).toBe(false);
    expect(spans[0]).toMatchObject({ kind: 'own_model.download', attributes: { outcome: 'failed' } });
    expect(spans[0]!.error).toMatch(/^artifact_digest_mismatch/);
  });

  it('regression: Cache Storage publishes no alias and keeps no blob for a mismatching file', async () => {
    const caches = new FakeCacheStorage();
    const store = createCacheStorageModelStore({ bucket: 'weights', caches: caches.asCacheStorage() });
    const fetch = answer('WEIRDOS', { [ARTIFACT_SHA256_HEADER]: SHA, [ARTIFACT_DIGEST_ALG_HEADER]: 'sha256' });
    await expect(downloadModel(store, 'm', { url: 'https://x/m', bytes: FILE.bytes, artifactFile: FILE }, { fetch })).rejects.toMatchObject({
      code: 'artifact_digest_mismatch',
    });
    expect(await store.has('m')).toBe(false);
    expect(await (await caches.open('weights-sha256')).keys()).toEqual([]);
  });

  it('regression: a response digest with no algorithm header is sha256 (the §2 contract) and is verified', async () => {
    const store = createMemoryModelStore();
    const spans: OwnModelSpan[] = [];
    const fetch = answer(WEIGHTS, { [ARTIFACT_SHA256_HEADER]: SHA });
    await downloadModel(store, 'm', { url: 'https://x/m', bytes: FILE.bytes, artifactFile: FILE }, { fetch, span: span(spans) });
    expect(await store.size('m')).toBe(FILE.bytes);
    expect(spans[0]).toMatchObject({ attributes: { digestAlg: 'sha256', outcome: 'verified' } });
  });

  it('regression: an artifact file with an unknown digest algorithm is refused before a byte is stored', async () => {
    const store = createMemoryModelStore();
    const spans: OwnModelSpan[] = [];
    const fetch = answer(WEIGHTS, { [ARTIFACT_SHA256_HEADER]: SHA, [ARTIFACT_DIGEST_ALG_HEADER]: 'md5' });
    await expect(
      downloadModel(store, 'm', { url: 'https://x/m', bytes: FILE.bytes, artifactFile: FILE }, { fetch, span: span(spans) }),
    ).rejects.toMatchObject({ code: 'artifact_digest_alg_missing' });
    expect(await store.has('m')).toBe(false);
    expect(spans[0]).toMatchObject({ attributes: { digestAlg: 'unknown', outcome: 'failed' } });
  });

  it('regression: without a content-length the expected size is the digest entry size, not the catalog size', async () => {
    const store = createMemoryModelStore();
    const fetch = async () => new Response(WEIGHTS, { headers: { [ARTIFACT_SHA256_HEADER]: SHA } });
    // A stale catalog size (99) would fail the length check; the entry's 7 bytes is what arrives.
    await downloadModel(store, 'm', { url: 'https://x/m', bytes: 99, artifactFile: FILE }, { fetch });
    expect(await store.size('m')).toBe(FILE.bytes);
  });
});
