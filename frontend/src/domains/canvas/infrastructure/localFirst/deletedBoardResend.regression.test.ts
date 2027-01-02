// @vitest-environment jsdom
/** What was changed on this device while its board was deleted in the workspace is kept, and sent once the board is back. */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, expect, it } from 'vitest';
import { createPlatformPolicy } from '@builderforce/local-first';
import { createWebSyncDriver } from '@/lib/localFirst/webSyncDriver';
import { createWebSyncLease } from '@/lib/localFirst/webSyncLease';
import { commitBoardDiff, createBoard, updateBoardHeader } from './boardCommit';
import { CANVAS_BOARD, CANVAS_OBJECT, type BoardPayload, type ObjectPayload } from './boardRecords';
import { readBoard } from './boardReplica';
import { boardRefusal } from './boardSyncOutcome';
import { ACCOUNT, boardOf, createFakeBoardServer, openTestStore, sticky, testContext, uuid } from './boardTestkit';
import { resendAfterReturn } from './deletedBoardResend';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

/** A board of two cards the workspace has. */
async function sentBoard() {
  const store = openTestStore(indexedDB, `deleted-${uuid()}`), server = createFakeBoardServer(), ctx = testContext(store);
  const driver = createWebSyncDriver({
    store, deviceId: 'device-a', destination: () => ACCOUNT, policy: createPlatformPolicy({ synchronize: true }),
    fetch: server.fetch, baseUrl: 'https://api.example', headers: { authorization: 'Bearer t' },
    lease: createWebSyncLease({ deviceId: 'device-a', locks: null }), events: new EventTarget(), debounceMs: 0, report: () => undefined,
  });
  open.push(store, { close: () => driver.stop() });
  const [boardId, x, y] = [uuid(), uuid(), uuid()];
  await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Plan' }, board: boardOf([sticky(x, 0, 'X'), sticky(y, 200, 'Y')]) });
  await driver.syncNow();
  return { store, server, ctx, driver, boardId, x, y };
}

it('regression: a name, an edited card, a new one and one taken away are sent after the board is back', async () => {
  const { store, server, ctx, driver, boardId, x, y } = await sentBoard();
  const held = server.entity(CANVAS_BOARD, boardId)!;
  held.deleted = true;
  const added = uuid(), { board } = (await readBoard(store, boardId))!;
  await commitBoardDiff(ctx, boardId, board, boardOf([sticky(x, 0, 'X again'), sticky(added, 400, 'New')]));
  await updateBoardHeader(ctx, boardId, { title: 'Budget' });
  await driver.syncNow();
  expect(await boardRefusal(store, boardId, ACCOUNT)).toBe('deleted');

  held.deleted = false;
  // Taking a card away was never refused.
  expect((await resendAfterReturn(store, boardId)).sort()).toEqual([boardId, x, added].sort());
  await driver.syncNow();
  expect((held.payload as BoardPayload).title).toBe('Budget');
  const titleOf = (id: string) => (server.entity(CANVAS_OBJECT, id)?.payload as ObjectPayload | undefined)?.content.title;
  expect([titleOf(x), titleOf(added)]).toEqual(['X again', 'New']);
  expect(server.entity(CANVAS_OBJECT, y)?.deleted).toBe(true);
  // Nothing is left over, refused or waiting.
  expect(await store.read((tx) => tx.pending())).toEqual([]);
  expect(await resendAfterReturn(store, boardId)).toEqual([]);
});

it('what was refused for another reason, or on another board, stays as it is', async () => {
  const { store, ctx, boardId, x, y } = await sentBoard(), { board } = (await readBoard(store, boardId))!;
  await commitBoardDiff(ctx, boardId, board, boardOf([sticky(x, 0, 'X again'), sticky(y, 200, 'Y')]));
  await store.transact(async (tx) => { for (const event of await tx.pending()) await tx.deadLetter(event.eventId, 'canvas_object_invalid', event.occurredAt); });
  expect(await resendAfterReturn(store, boardId)).toEqual([]);
  expect(await resendAfterReturn(store, uuid())).toEqual([]);
  expect((await store.read((tx) => tx.pending())).map((event) => event.deadLetter?.reason)).toEqual(['canvas_object_invalid']);
});
