// @vitest-environment jsdom
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { createBlobStore, type BlobStore } from './blobStore';
import { openTestBlobs, uuid } from './boardTestkit';

let store: BlobStore;
afterEach(() => { store.close(); });

describe('blob store: ids', () => {
  it('lists the ids under a prefix, wherever they sort among the others', async () => {
    store = openTestBlobs(indexedDB, `ids-${uuid()}`);
    expect(await store.ids('import-')).toEqual([]);
    for (const id of ['0a', 'import-2', 'import', 'import-1', 'zz']) await store.put(id, new Blob(['x']));
    expect(await store.ids('import-')).toEqual(['import-1', 'import-2']);
    expect(await store.ids('zzz')).toEqual([]);
  });
});

describe('blob store: reserveBytes', () => {
  it('refuses bytes that would leave less than the reserved room', async () => {
    store = createBlobStore({ indexedDB, dbName: `reserve-${uuid()}`, opfs: null, estimate: async () => ({ quota: 10, usage: 0 }), hash: async () => 'hash' });
    const six = new Blob(['123456']);
    await expect(store.put('receipt', six, { reserveBytes: 6 })).rejects.toMatchObject({ reason: 'storage-full' });
    await expect(store.put('media', six)).resolves.toMatchObject({ bytes: 6 });
  });
});
