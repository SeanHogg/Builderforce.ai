import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sha256 } from '@seanhogg/builderforce-memory/retrieval';
import { FakeCacheStorage } from '../testing/fakeCacheStorage.js';
import { createCacheStorageModelStore } from './cacheStorageModelStore.js';
import { downloadModel } from './download.js';

/**
 * Bytes hashed per byte downloaded, deterministic: the browser's sha256 is JavaScript, so hashing a
 * file for its digest check AND again for its content address cost 60% more wall time per download.
 */
const BYTES = 64 * 1024;
const WEIGHTS = new Uint8Array(BYTES).map((_, i) => i % 251);
const SHA = createHash('sha256').update(WEIGHTS).digest('hex');

afterEach(() => vi.restoreAllMocks());

/** Spy the hasher: how many payload bytes it was fed (its own padding goes through `update` too, after the file). */
function countHashed(): () => number {
  let hashed = 0;
  const update = Sha256.prototype.update;
  vi.spyOn(Sha256.prototype, 'update').mockImplementation(function (this: Sha256, data: Uint8Array | string) {
    if (data.length >= 1024) hashed += data.length;
    return update.call(this, data);
  });
  return () => hashed;
}

function target() {
  const caches = new FakeCacheStorage();
  return { caches, store: createCacheStorageModelStore({ bucket: 'weights', caches: caches.asCacheStorage() }) };
}
const answer = (bytes: Uint8Array) => async () => new Response(bytes.slice(), { headers: { 'content-length': String(bytes.byteLength) } });
const blobsOf = async (caches: FakeCacheStorage) => (await (await caches.open('weights-sha256')).keys()).map((key) => (typeof key === 'string' ? key : key.url));

describe('downloadModel — hash budget', () => {
  it('regression: a sha256-verified file is hashed ONCE, and stored under that very digest', async () => {
    const hashed = countHashed();
    const { caches, store } = target();
    await downloadModel(store, 'https://x/m', { url: 'https://x/m', bytes: BYTES, artifactFile: { path: 'm', bytes: BYTES, sha256: SHA } }, { fetch: answer(WEIGHTS) });
    expect(hashed()).toBe(BYTES);
    expect(await blobsOf(caches)).toEqual([expect.stringContaining(`sha256/${SHA}`)]);
  });

  it('a file with no published sha256 is still hashed (once) for its address', async () => {
    const hashed = countHashed();
    const { caches, store } = target();
    await downloadModel(store, 'https://x/m', { url: 'https://x/m', bytes: BYTES, hubFile: { repo: 'a/b', path: 'm' } }, { fetch: answer(WEIGHTS) });
    expect(hashed()).toBe(BYTES);
    expect(await blobsOf(caches)).toEqual([expect.stringContaining(`sha256/${SHA}`)]);
  });

  it('regression: a body that does not match is never published under the digest it claimed', async () => {
    const { caches, store } = target();
    const wrong = WEIGHTS.slice().reverse();
    await expect(
      downloadModel(store, 'https://x/m', { url: 'https://x/m', bytes: BYTES, artifactFile: { path: 'm', bytes: BYTES, sha256: SHA } }, { fetch: answer(wrong) }),
    ).rejects.toMatchObject({ code: 'artifact_digest_mismatch' });
    expect(await store.has('https://x/m')).toBe(false);
    expect(await blobsOf(caches)).toEqual([]);
  });
});
