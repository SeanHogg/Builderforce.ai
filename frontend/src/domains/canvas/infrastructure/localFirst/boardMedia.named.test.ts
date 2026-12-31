// @vitest-environment jsdom
/** Media stored under a given id, which an import that runs twice stores twice. */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import { createBoard } from './boardCommit';
import { attachBoardMedia } from './boardMedia';
import { readBoard } from './boardReplica';
import { boardOf, openTestBlobs, openTestStore, testContext, uuid } from './boardTestkit';

let store: ReturnType<typeof openTestStore>;
let blobs: ReturnType<typeof openTestBlobs>;
let boardId: string;
let mediaId: string;

beforeEach(async () => {
  [boardId, mediaId] = [uuid(), uuid()];
  store = openTestStore(indexedDB, `named-${boardId}`);
  blobs = openTestBlobs(indexedDB, `named-${boardId}-blobs`);
  await createBoard(testContext(store), { boardId, destination: UNBOUND_DESTINATION, header: { title: 'Board' }, board: boardOf([]) });
});
afterEach(() => { store.close(); blobs.close(); });

const attach = (ctx = testContext(store)) => attachBoardMedia(ctx, blobs, { boardId, mediaId, file: new Blob(['figure'], { type: 'image/png' }), name: 'figure.png' });
/** The store, whose next `count` transactions fail. */
const failing = (count: number) => {
  let left = count;
  const transact: typeof store.transact = (work) => {
    if (left <= 0) return store.transact(work);
    left -= 1;
    return Promise.reject(new Error('store_busy'));
  };
  return { ...testContext(store), store: { ...store, transact } as typeof store };
};

describe('named media', () => {
  it('regression: is not written again while the board holds it', async () => {
    const first = await attach();
    const put = vi.spyOn(blobs, 'put');
    expect(await attach()).toEqual(first);
    expect(put).not.toHaveBeenCalled();
  });

  it('gets its bytes back when only the manifest is left', async () => {
    await attach();
    await blobs.delete(mediaId);
    await attach();
    expect(await blobs.ids(mediaId)).toEqual([mediaId]);
    expect((await readBoard(store, boardId))!.media).toHaveLength(1);
  });

  it('regression: a failed store leaves the bytes an earlier manifest names', async () => {
    await attach();
    await blobs.delete(mediaId);
    await expect(attach(failing(1))).rejects.toThrow('store_busy');
    expect(await blobs.ids(mediaId)).toEqual([mediaId]);
  });

  it('regression: of two identical figures stored at once, one that fails does not take the other\'s bytes', async () => {
    const ctx = failing(1);
    const outcomes = await Promise.allSettled([attach(ctx), attach(ctx)]);
    expect(outcomes.map(({ status }) => status)).toEqual(['rejected', 'fulfilled']);
    expect(await blobs.ids(mediaId)).toEqual([mediaId]);
    expect((await readBoard(store, boardId))!.media).toHaveLength(1);
  });

  it('a failed store that nothing names leaves no bytes', async () => {
    await expect(attach(failing(1))).rejects.toThrow('store_busy');
    expect(await blobs.ids(mediaId)).toEqual([]);
  });
});
