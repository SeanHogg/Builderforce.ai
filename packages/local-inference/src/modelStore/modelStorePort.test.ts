import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { FakeCacheStorage } from '../testing/fakeCacheStorage.js';
import { createCacheStorageModelStore } from './cacheStorageModelStore.js';
import { downloadModel } from './download.js';
import { createIdbModelStore } from './idbModelStore.js';
import { createMemoryModelStore } from './memoryModelStore.js';
import type { ModelStore } from './port.js';

/**
 * ONE contract, every adapter: the port is only a port if a consumer (the residency spill
 * sink, the weight cache, the model picker) cannot tell which mechanism holds the bytes.
 */
const ADAPTERS: ReadonlyArray<[string, () => ModelStore]> = [
  ['memory', () => createMemoryModelStore()],
  ['indexeddb', () => createIdbModelStore({ indexedDB: new IDBFactory() })],
  ['cache storage', () => createCacheStorageModelStore({ caches: new FakeCacheStorage().asCacheStorage() })],
];

const bytesOf = (...values: number[]): ArrayBuffer => new Uint8Array(values).buffer;

function bodyOf(...parts: number[]): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (i < parts.length) controller.enqueue(new Uint8Array(parts[i++]!).fill(3));
      else controller.close();
    },
  });
}

describe.each(ADAPTERS)('ModelStore contract: %s', (_name, make) => {
  it.each([4, 16])('keeps the previous revision when a replacement supplies %i of 12 bytes', async length => {
    const store = make();
    await store.putStream('m', bodyOf(8), { size: 8 });
    const fetch = async () => new Response(bodyOf(length), { headers: { 'content-length': '12' } });
    await expect(downloadModel(store, 'm', { url: 'https://x/m', bytes: 12 }, { fetch })).rejects.toThrow('download_incomplete');
    expect(await store.size('m')).toBe(8);
  });

  it('puts, gets, sizes, lists and deletes', async () => {
    const store = make();
    expect(await store.get('a')).toBeUndefined();
    expect(await store.has('a')).toBe(false);
    expect(await store.size('a')).toBeUndefined();
    await store.put('a', { bytes: bytesOf(1, 2, 3), size: 3, quantization: 'q4', paramsB: 1.5 });
    expect(await store.has('a')).toBe(true);
    expect(await store.size('a')).toBe(3);
    const entry = await store.get('a');
    expect(new Uint8Array(entry!.bytes)).toEqual(new Uint8Array([1, 2, 3]));
    expect(entry).toMatchObject({ size: 3, quantization: 'q4', paramsB: 1.5 });
    expect((await store.keys()).length).toBe(1);
    await store.delete('a');
    expect(await store.has('a')).toBe(false);
    expect(await store.keys()).toEqual([]);
  });

  it('does not retain the caller buffer and hands back one the caller owns', async () => {
    const store = make();
    const input = bytesOf(9, 9);
    await store.put('k', { bytes: input, size: 2 });
    new Uint8Array(input).fill(0);
    const first = await store.get('k');
    expect(new Uint8Array(first!.bytes)).toEqual(new Uint8Array([9, 9]));
    new Uint8Array(first!.bytes).fill(1);
    expect(new Uint8Array((await store.get('k'))!.bytes)).toEqual(new Uint8Array([9, 9]));
  });

  it('stores a body as it arrives and opens it back as a stream', async () => {
    const store = make();
    await store.putStream('s', bodyOf(2, 3), { size: 5 });
    expect(await store.size('s')).toBe(5);
    const opened = await store.open('s');
    expect(opened?.bytes).toBe(5);
    expect((await new Response(opened!.stream).arrayBuffer()).byteLength).toBe(5);
    expect(await store.open('missing')).toBeUndefined();
  });

  it('leaves nothing behind when the body errors mid-way', async () => {
    const store = make();
    const broken = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('reset'));
      },
    });
    await expect(store.putStream('b', broken, { size: 4 })).rejects.toThrow('reset');
    expect(await store.has('b')).toBe(false);
  });
});

describe('downloadModel', () => {
  it('regression: verifies the byte count and removes a short body', async () => {
    const store = createMemoryModelStore();
    const fetch = async () => new Response(bodyOf(4), { headers: { 'content-length': '12' } });
    await expect(downloadModel(store, 'm', { url: 'https://x/m', bytes: 12 }, { fetch })).rejects.toThrow(
      /download_incomplete: 4 of 12/,
    );
    expect(await store.has('m')).toBe(false);
  });

  it('falls back to the declared size when the response states none, and reports progress', async () => {
    const store = createMemoryModelStore();
    const progress: number[] = [];
    const fetch = async () => new Response(bodyOf(5, 5));
    await downloadModel(store, 'm', { url: 'https://x/m', bytes: 10 }, { fetch, onProgress: (f) => progress.push(f) });
    expect(progress).toEqual([0.5, 1]);
    expect(await store.size('m')).toBe(10);
  });
});

describe('content-addressed browser weights', () => {
  it('shares identical downloads and keeps their blob until the final reference is removed', async () => {
    const caches = new FakeCacheStorage();
    const store = createCacheStorageModelStore({ bucket: 'weights', caches: caches.asCacheStorage() });
    await Promise.all(['model-a', 'model-b'].map(key => store.putStream(key, bodyOf(2, 3))));
    const blobs = await caches.open('weights-sha256');
    expect((await blobs.keys()).map(k => k.url)).toHaveLength(1);
    expect((await blobs.keys())[0]?.url).toMatch(/\/sha256\/[0-9a-f]{64}$/);
    await store.delete('model-a');
    expect((await store.get('model-b'))?.size).toBe(5);
    expect(await blobs.keys()).toHaveLength(1);
    await store.delete('model-b');
    expect(await blobs.keys()).toEqual([]);
  });

  it('preserves legacy entries and collects bytes abandoned before alias publication', async () => {
    const caches = new FakeCacheStorage();
    const aliases = await caches.open('weights');
    await aliases.put('legacy', new Response(bytesOf(3, 2, 1)));
    const blobs = await caches.open('weights-sha256');
    await blobs.put('https://weights.builderforce.invalid/stage/abandoned', new Response(bytesOf(1)));
    const store = createCacheStorageModelStore({ bucket: 'weights', caches: caches.asCacheStorage() });
    expect(new Uint8Array((await store.get('legacy'))!.bytes)).toEqual(new Uint8Array([3, 2, 1]));
    await store.putStream('another', bodyOf(2));
    expect(await blobs.keys()).toHaveLength(1);
    expect(await blobs.match('https://weights.builderforce.invalid/stage/abandoned')).toBeUndefined();
    expect(await store.has('legacy')).toBe(true);
  });
});
