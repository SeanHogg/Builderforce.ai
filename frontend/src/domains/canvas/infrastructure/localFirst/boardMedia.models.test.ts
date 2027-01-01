// @vitest-environment jsdom
/** A 3D model on a local board keeps the workspace asset store's own, larger ceiling; nothing else does. */
import { indexedDB } from 'fake-indexeddb';
import { expect, it, vi } from 'vitest';
import { ASSET_MAX_MODEL_BYTES } from '@builderforce/asset-limits';
import { UNBOUND_DESTINATION } from '@builderforce/local-first';
import { createBoard } from './boardCommit';
import { attachBoardMedia } from './boardMedia';
import { boardOf, openTestBlobs, openTestStore, testContext, uuid } from './boardTestkit';

it.each([
  ['a model the browser knows only by its name', 'tower.glb', '', ASSET_MAX_MODEL_BYTES],
  ['a picture', 'tower.png', 'image/png', undefined],
  ['a picture named like a model', 'tower.glb', 'image/png', undefined],
])('stores %s under its own ceiling', async (_what, name, type, ceiling) => {
  const boardId = uuid();
  const store = openTestStore(indexedDB, `models-${boardId}`);
  const blobs = openTestBlobs(indexedDB, `models-${boardId}-blobs`);
  await createBoard(testContext(store), { boardId, destination: UNBOUND_DESTINATION, header: { title: 'Board' }, board: boardOf([]) });
  const put = vi.spyOn(blobs, 'put');
  await attachBoardMedia(testContext(store), blobs, { boardId, file: new Blob(['x'], { type }), name });
  expect(put.mock.calls[0]![2]?.fileBytes).toBe(ceiling);
  store.close();
  blobs.close();
});
