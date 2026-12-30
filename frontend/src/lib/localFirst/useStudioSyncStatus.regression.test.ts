// @vitest-environment jsdom
/** What one board's status says for a role that may not push, whatever the rest of the workspace is owed. */
import { renderHook, waitFor } from '@testing-library/react';
import { UNBOUND_DESTINATION, type EntityDestination, type LocalFirstStore } from '@builderforce/local-first';
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { countBoardOwed } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { ACCOUNT, AT, boardOf, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';

const world = vi.hoisted(() => ({ mayPush: false, store: undefined as unknown, driver: {} as object }));

vi.mock('./studioRuntime', () => ({
  getStudioRuntime: async () => ({ store: world.store, driver: { status: () => world.driver, subscribe: () => () => undefined } }),
  studioDestination: () => ACCOUNT,
}));
vi.mock('./syncPushRole', () => ({ mayPushDeviceWork: () => world.mayPush }));

import { useStudioSyncStatus } from './useStudioSyncStatus';

let store: ReturnType<typeof openTestStore>;

/** A board of `notes` stickies; bound, it owes its header and each of them. */
async function boardWith(notes: number, destination: EntityDestination = ACCOUNT): Promise<string> {
  const boardId = uuid();
  await createBoard(testContext(store), { boardId, destination, header: { title: 'Board' }, board: boardOf(Array.from({ length: notes }, (_, x) => sticky(uuid(), x))) });
  return boardId;
}

/** The server has accepted everything queued so far: each row gets its mapping. */
const sendAll = (from: LocalFirstStore) => from.transact(async (tx) => {
  const events = await tx.pending();
  for (const { destination, entityType, clientEntityId } of events) {
    await tx.putMapping({ destination, entityType, clientEntityId, serverId: clientEntityId, serverVersion: 1 });
  }
  await tx.acknowledge(events.map((event) => event.eventId));
});

const shownFor = (boardId: string) => renderHook(() => useStudioSyncStatus(boardId)).result;

beforeEach(() => {
  store = openTestStore(indexedDB, `board-status-${uuid()}`);
  world.store = store;
  world.mayPush = false;
  // The driver's answer for this role: what the WHOLE workspace is owed.
  world.driver = { state: 'unbound', heldFor: 'role', pending: 9 };
});
afterEach(() => { vi.restoreAllMocks(); store.close(); });

it('regression: a saved board reads as saved while another board is still owed', async () => {
  const saved = await boardWith(1);
  await sendAll(store);
  await boardWith(3);
  const shown = shownFor(saved);
  await waitFor(() => expect(shown.current).toEqual({ state: 'idle', heldFor: undefined, pending: 0 }));
});

it('a saved board reads as offline while the browser is', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const saved = await boardWith(1);
  await sendAll(store);
  const shown = shownFor(saved);
  await waitFor(() => expect(shown.current).toEqual({ state: 'offline', heldFor: undefined, pending: 0 }));
});

it('regression: a board that owes something names the role, with its own count', async () => {
  const owing = await boardWith(2);
  await boardWith(3);
  const shown = shownFor(owing);
  await waitFor(() => expect(shown.current).toEqual({ state: 'unbound', heldFor: 'role', pending: 3 }));
});

it('regression: an unbound board is not called saved, and owes nothing, though the driver is settled', async () => {
  world.driver = { state: 'idle', pending: 0 };
  const shown = shownFor(await boardWith(1, UNBOUND_DESTINATION));
  await waitFor(() => expect(shown.current).toEqual({ state: 'unbound', heldFor: 'role', pending: 0 }));
});

it('regression: a board whose creation the server refused for good is not called saved', async () => {
  world.driver = { state: 'idle', pending: 0 };
  const refused = await boardWith(0);
  await store.transact(async (tx) => {
    for (const event of await tx.pending()) await tx.deadLetter(event.eventId, 'refused', AT);
  });
  const shown = shownFor(refused);
  await waitFor(() => expect(shown.current).toEqual({ state: 'unbound', heldFor: 'role', pending: 0 }));
});

it('regression: a board bound to another workspace is not called saved in this one', async () => {
  world.driver = { state: 'idle', pending: 0 };
  const elsewhere = await boardWith(1, { ...ACCOUNT, tenantId: 'tenant-2' });
  await sendAll(store);
  const shown = shownFor(elsewhere);
  await waitFor(() => expect(shown.current).toEqual({ state: 'unbound', heldFor: 'role', pending: 0 }));
});

it('a board this device does not hold is the server\'s, so nothing of it is kept back', async () => {
  const shown = shownFor(uuid());
  await waitFor(() => expect(shown.current).toEqual({ state: 'idle', heldFor: undefined, pending: 0 }));
});

it('a role that may push sees the driver\'s own status', async () => {
  world.mayPush = true;
  world.driver = { state: 'held', pending: 9 };
  const shown = shownFor(await boardWith(1));
  await waitFor(() => expect(shown.current).toEqual({ state: 'held', pending: 9 }));
});

it('does not count an event the server refused for good', async () => {
  const boardId = await boardWith(2);
  await store.transact(async (tx) => {
    const refused = (await tx.pending()).find((event) => event.clientEntityId !== boardId)!;
    await tx.deadLetter(refused.eventId, 'refused', AT);
  });
  expect(await countBoardOwed(store, boardId, ACCOUNT)).toBe(2);
});
