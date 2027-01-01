// @vitest-environment jsdom
/** What one board's status says for a role that may not push, whatever the rest of the workspace is owed. */
import { renderHook, waitFor } from '@testing-library/react';
import { UNBOUND_DESTINATION, createPlatformPolicy, createSyncCoordinator, type EntityDestination, type LocalFirstStore } from '@builderforce/local-first';
import { indexedDB } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { listBoardConflicts, resolveBoardConflict } from '@/domains/canvas/infrastructure/localFirst/boardConflicts';
import { CANVAS_OBJECT, boardCreateKey, eventKey, persistedObjectOf, type ObjectPayload } from '@/domains/canvas/infrastructure/localFirst/boardRecords';
import { ingestFromServer } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { countBoardOwed, isBoardChangeRefused } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { ACCOUNT, AT, boardOf, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';

const world = vi.hoisted(() => ({ mayPush: false, boardsOnly: false, store: undefined as unknown, driver: {} as object }));

vi.mock('./studioRuntime', () => ({
  getStudioRuntime: async () => ({ store: world.store, driver: { status: () => world.driver, subscribe: () => () => undefined } }),
  studioDestination: () => ACCOUNT,
}));
vi.mock('./syncPushRole', () => ({ devicePushScope: () => (world.mayPush ? 'all' : world.boardsOnly ? 'boards' : 'none') }));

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
  world.boardsOnly = false;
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

it('regression: for a role that saves boards only, a saved board reads as saved while other work is kept back', async () => {
  world.boardsOnly = true;
  const saved = await boardWith(1);
  await sendAll(store);
  const shown = shownFor(saved);
  await waitFor(() => expect(shown.current).toEqual({ state: 'idle', heldFor: undefined, pending: 0 }));
  const anyBoard = renderHook(() => useStudioSyncStatus()).result;
  await waitFor(() => expect(anyBoard.current).toEqual({ state: 'idle', heldFor: undefined, pending: 0 }));
});

it('a role that saves boards only sees the driver\'s own status while boards are owed', async () => {
  world.boardsOnly = true;
  world.driver = { state: 'held', pending: 2 };
  const shown = shownFor(await boardWith(1));
  await waitFor(() => expect(shown.current).toEqual({ state: 'held', pending: 2 }));
});

it('for a role that saves boards only, a board not in this workspace is on this device only, and the role is not the reason', async () => {
  world.boardsOnly = true;
  world.driver = { state: 'idle', pending: 0 };
  const shown = shownFor(await boardWith(1, UNBOUND_DESTINATION));
  await waitFor(() => expect(shown.current).toEqual({ state: 'unbound', heldFor: undefined, pending: 0 }));
});

describe('a change of the board the server refused for good', () => {
  /** A saved board, then one more change of its card, refused for good. Returns the board and the card. */
  async function boardWithRefusedEdit(): Promise<{ boardId: string; cardId: string }> {
    const boardId = await boardWith(1);
    const cardId = (await store.read((tx) => tx.pending())).find((event) => event.clientEntityId !== boardId)!.clientEntityId;
    await sendAll(store);
    await editCard(boardId, cardId, 2, 1);
    await refusePending();
    return { boardId, cardId };
  }
  /** One more change of the card, over the version this device predicts. */
  const editCard = (boardId: string, cardId: string, version: number, baseVersion: number) => store.transact((tx) => tx.append({
    idempotencyKey: eventKey(CANVAS_OBJECT, cardId, version), clientEntityId: cardId, entityType: CANVAS_OBJECT, operation: 'update', schemaVersion: 1,
    occurredAt: AT, baseVersion, dependsOn: [boardCreateKey(boardId)], destination: ACCOUNT, payload: { boardId },
  }));
  const refusePending = () => store.transact(async (tx) => {
    for (const event of await tx.pending()) await tx.deadLetter(event.eventId, 'canvas_object_invalid', AT);
  });
  /** The server accepts everything still waiting, through the one sync coordinator. */
  const acceptPending = (serverVersion: number) => createSyncCoordinator({
    store, deviceId: 'device-a', policy: createPlatformPolicy({ synchronize: true }), lease: { run: (_owner, work) => work() },
    transport: {
      pull: async () => ({ records: [] }),
      push: async ({ events }) => events.map(({ eventId, clientEntityId }) => ({ eventId, status: 'accepted' as const, receivedAt: AT, serverId: clientEntityId, serverVersion })),
    },
  }).synchronize(ACCOUNT);
  const REFUSED = { state: 'unbound', heldFor: 'refusal', pending: 0 };

  it.each([['every role that pushes everything', true, false], ['a role that saves boards only', false, true], ['a role that may not push', false, false]])(
    'regression: the board does not read as saved, for %s', async (_who, mayPush, boardsOnly) => {
      world.mayPush = mayPush;
      world.boardsOnly = boardsOnly;
      world.driver = { state: 'idle', pending: 0 };
      const shown = shownFor((await boardWithRefusedEdit()).boardId);
      await waitFor(() => expect(shown.current).toEqual(REFUSED));
    });

  it.each([['settled', 'idle'], ['waiting to send', 'held']])('regression: a board deleted in the workspace is said to be, with its notes still owed, while the driver is %s', async (_case, state) => {
    world.mayPush = true;
    world.driver = { state, pending: 2 };
    const boardId = await boardWith(2);
    await store.transact(async (tx) => {
      const create = (await tx.pending()).find((event) => event.clientEntityId === boardId)!;
      await tx.deadLetter(create.eventId, 'canvas_board_deleted', AT);
    });
    const shown = shownFor(boardId);
    await waitFor(() => expect(shown.current).toEqual({ state: 'unbound', heldFor: 'deleted', pending: 0 }));
    expect(await countBoardOwed(store, boardId, ACCOUNT)).toBe(2);
  });

  it('says nothing about another board, nor about the board once a later write of the same card is on the server', async () => {
    world.mayPush = true;
    world.driver = { state: 'idle', pending: 0 };
    const { boardId, cardId } = await boardWithRefusedEdit();
    const other = await boardWith(0);
    const shownOther = shownFor(other);
    await waitFor(() => expect(shownOther.current).toEqual({ state: 'idle', pending: 0 }));
    await editCard(boardId, cardId, 3, 1);
    await acceptPending(2);
    const shown = shownFor(boardId);
    await waitFor(() => expect(shown.current).toEqual({ state: 'idle', pending: 0 }));
  });

  it('regression: two edits refused in a row, then one accepted, read as saved', async () => {
    const { boardId, cardId } = await boardWithRefusedEdit();
    await editCard(boardId, cardId, 3, 2);
    await refusePending();
    expect(await isBoardChangeRefused(store, boardId, ACCOUNT)).toBe(true);
    await editCard(boardId, cardId, 4, 1);
    await acceptPending(2);
    expect(await isBoardChangeRefused(store, boardId, ACCOUNT)).toBe(false);
  });

  it('an edit refused after an accepted one still says so', async () => {
    const { boardId, cardId } = await boardWithRefusedEdit();
    await editCard(boardId, cardId, 3, 1);
    await acceptPending(2);
    await editCard(boardId, cardId, 4, 2);
    await refusePending();
    expect(await isBoardChangeRefused(store, boardId, ACCOUNT)).toBe(true);
  });

  it('says nothing once the person takes the server value of the card', async () => {
    const { boardId, cardId } = await boardWithRefusedEdit();
    const card = (await store.read((tx) => tx.get<ObjectPayload>(CANVAS_OBJECT, cardId)))!.payload;
    await ingestFromServer(store, {
      id: boardId, title: 'Board', revision: 5, versions: { [boardId]: 1, [cardId]: 2 }, timeline: [],
      graph: { objects: [persistedObjectOf(cardId, { ...card, content: { ...card.content, title: 'Theirs' } })], connections: [] },
    }, ACCOUNT);
    // The refused edit is offered first; it is kept (and still reads as unsaved) until the person chooses.
    expect(await isBoardChangeRefused(store, boardId, ACCOUNT)).toBe(true);
    const [offer] = await listBoardConflicts(store, boardId);
    await resolveBoardConflict(testContext(store), offer!.id, 'theirs');
    expect(await isBoardChangeRefused(store, boardId, ACCOUNT)).toBe(false);
  });

  it('counts a card the server never took only while this device still shows it', async () => {
    const boardId = await boardWith(1);
    const cardId = (await store.read((tx) => tx.pending())).find((event) => event.clientEntityId !== boardId)!.clientEntityId;
    await store.transact(async (tx) => {
      const card = (await tx.pending()).find((event) => event.clientEntityId === cardId)!;
      await tx.deadLetter(card.eventId, 'canvas_object_invalid', AT);
    });
    expect(await isBoardChangeRefused(store, boardId, ACCOUNT)).toBe(true);
    await store.transact(async (tx) => {
      const card = (await tx.get(CANVAS_OBJECT, cardId))!;
      await tx.put({ ...card, version: card.version + 1, deletedAt: AT });
    });
    expect(await isBoardChangeRefused(store, boardId, ACCOUNT)).toBe(false);
  });
});

it('does not count an event the server refused for good', async () => {
  const boardId = await boardWith(2);
  await store.transact(async (tx) => {
    const refused = (await tx.pending()).find((event) => event.clientEntityId !== boardId)!;
    await tx.deadLetter(refused.eventId, 'refused', AT);
  });
  expect(await countBoardOwed(store, boardId, ACCOUNT)).toBe(2);
});
