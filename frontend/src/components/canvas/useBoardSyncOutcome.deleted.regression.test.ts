// @vitest-environment jsdom
/* regression: a session deleted in the workspace was announced as accepted, and became "what I was working on". */
import { renderHook, waitFor } from '@testing-library/react';
import { indexedDB } from 'fake-indexeddb';
import { expect, it, vi } from 'vitest';
import { createBoard, updateBoardHeader } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { CANVAS_BOARD } from '@/domains/canvas/infrastructure/localFirst/boardRecords';
import { ACCOUNT, AT, boardOf, openTestStore, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';

const world = vi.hoisted(() => ({ store: undefined as unknown }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({
  getStudioRuntime: async () => ({ store: world.store, driver: { subscribe: () => () => undefined } }),
  studioDestination: () => ACCOUNT,
}));

import { useBoardSyncOutcome } from './useBoardSyncOutcome';

it('regression: a session known to be deleted in the workspace is not announced as accepted, and another one is', async () => {
  const store = openTestStore(indexedDB, `outcome-${uuid()}`);
  world.store = store;
  const ctx = testContext(store);
  const [deleted, live] = [uuid(), uuid()];
  for (const boardId of [deleted, live]) {
    await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Board' }, board: boardOf([]) });
    await store.transact(async (tx) => {
      await tx.acknowledge((await tx.pending()).map((event) => event.eventId));
      await tx.putMapping({ destination: ACCOUNT, entityType: CANVAS_BOARD, clientEntityId: boardId, serverId: boardId, serverVersion: 1 });
    });
  }
  await updateBoardHeader(ctx, deleted, { title: 'Late' });
  await store.transact(async (tx) => { for (const event of await tx.pending()) await tx.deadLetter(event.eventId, 'canvas_board_deleted', AT); });

  const accepted = vi.fn();
  renderHook(() => useBoardSyncOutcome(deleted, true, accepted));
  renderHook(() => useBoardSyncOutcome(live, true, accepted));
  await waitFor(() => expect(accepted).toHaveBeenCalledWith(live));
  expect(accepted).toHaveBeenCalledTimes(1);
  store.close();
});
