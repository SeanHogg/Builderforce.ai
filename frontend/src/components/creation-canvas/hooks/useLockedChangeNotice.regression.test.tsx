// @vitest-environment jsdom
/** regression: a change the server held back because somebody else is editing the object said nothing here. */
import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { indexedDB } from 'fake-indexeddb';
import { afterEach, expect, it, vi } from 'vitest';
import type { CanvasBoard } from '@/domains/canvas/domain/canvasBoard';
import { commitBoardDiff, createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { CANVAS_EDGE } from '@/domains/canvas/infrastructure/localFirst/boardRecords';
import { changesHeldByLock } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { ACCOUNT, AT, boardOf, link, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';

const world = vi.hoisted(() => ({ store: undefined as unknown, round: undefined as undefined | ((status: object) => void) }));
vi.mock('@/lib/localFirst/studioRuntime', () => ({
  getStudioRuntime: async () => ({ store: world.store, driver: { subscribe: (listener: (status: object) => void) => { world.round = listener; return () => undefined; } } }),
  studioDestination: () => ACCOUNT,
}));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useLockedChangeNotice } from './useLockedChangeNotice';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const store of open.splice(0)) store.close(); });

/** A session the server has, with two connected objects, and a later board of it the server answers by holding every change. */
async function held(next: (a: string, b: string, edge: string) => CanvasBoard) {
  const store = openTestStore(indexedDB, `locked-${uuid()}`);
  open.push(store);
  const ctx = testContext(store);
  const [boardId, a, b, edge] = [uuid(), uuid(), uuid(), uuid()];
  const board = boardOf([sticky(a, 0), sticky(b, 400)], [link(edge, a, b)]);
  await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'B' }, board });
  await store.transact(async (tx) => {
    const sent = await tx.pending();
    await tx.acknowledge(sent.map((event) => event.eventId));
    for (const { entityType, clientEntityId } of sent) await tx.putMapping({ destination: ACCOUNT, entityType, clientEntityId, serverId: clientEntityId, serverVersion: 1 });
  });
  await commitBoardDiff(ctx, boardId, board, next(a, b, edge));
  const hold = () => store.transact(async (tx) => {
    for (const event of await tx.pending()) await tx.hold(event.eventId, { holdKind: 'rejected', holdDetail: 'canvas_object_locked', holdAttempts: 1, heldSince: AT, nextAttemptAt: AT });
  });
  return { store, boardId, hold };
}

it('regression: it says so once for a change that is held, and not again for the same one', async () => {
  const { store, boardId, hold } = await held((a, b) => boardOf([sticky(a, 0), sticky(b, 400)]));
  world.store = store;
  const setNotice = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues session={{ sessionId: boardId, persistence: 'server' }}
    board={{ setNotice } as never} boardState={{ t: (key: string) => key } as never}>{children}</CanvasTestValues>;
  renderHook(useLockedChangeNotice, { wrapper });
  await waitFor(() => expect(world.round).toBeDefined());
  expect(setNotice).not.toHaveBeenCalled();
  await hold();
  act(() => world.round!({ lastSummary: { rejected: 1 } }));
  await waitFor(() => expect(setNotice).toHaveBeenCalledExactlyOnceWith('noticeObjectLocked'));
  act(() => world.round!({ lastSummary: { rejected: 1 } }));
  await changesHeldByLock(store, boardId, ACCOUNT);
  expect(setNotice).toHaveBeenCalledTimes(1);
});

it('a connection that went with its own object is not told of, and one that was taken away is', async () => {
  const withObject = await held((_a, b) => boardOf([sticky(b, 400)]));
  await withObject.hold();
  const events = await withObject.store.read((tx) => tx.pending());
  const told = await changesHeldByLock(withObject.store, withObject.boardId, ACCOUNT);
  expect(told).toEqual(events.filter(({ entityType }) => entityType !== CANVAS_EDGE).map(({ eventId }) => eventId));
  expect(events).toHaveLength(told.length + 1);

  const alone = await held((a, b) => boardOf([sticky(a, 0), sticky(b, 400)]));
  await alone.hold();
  expect(await changesHeldByLock(alone.store, alone.boardId, ACCOUNT)).toHaveLength(1);
});
