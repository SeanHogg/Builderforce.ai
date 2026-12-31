// @vitest-environment jsdom
/** A board with a card still waiting for its media is not called saved, whatever the role, and the status follows the card. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT, AT } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';
import { importingBoard } from '@/domains/canvas/infrastructure/localFirst/heldBackTestkit';

const world = vi.hoisted(() => ({ scope: 'all', store: undefined as unknown, driver: {} as object }));

vi.mock('./studioRuntime', () => ({
  getStudioRuntime: async () => ({
    store: world.store,
    driver: { status: () => world.driver, subscribe: () => () => undefined },
  }),
  studioDestination: () => ACCOUNT,
}));
// Only what the hook is told of the role: the kit's own driver keeps the real permit.
vi.mock('./syncPushRole', async (original) => ({ ...await original<typeof import('./syncPushRole')>(), devicePushScope: () => world.scope }));

import { useStudioSyncStatus } from './useStudioSyncStatus';

let kit: Awaited<ReturnType<typeof importingBoard>>;

beforeEach(async () => {
  kit = await importingBoard();
  world.store = kit.store;
  world.scope = 'all';
  world.driver = { state: 'idle', pending: 0 };
});
afterEach(() => { vi.restoreAllMocks(); kit.close(); });

const holdCardBack = async () => kit.writeCard({ markdown: `![Figure](${(await kit.attach('figure.png')).url})` });
const shown = () => renderHook(() => useStudioSyncStatus(kit.boardId)).result;

describe('a board with a card waiting for its media', () => {
  it.each(['all', 'boards'])('regression: is waiting to send, not saved, for a role that pushes %s', async (scope) => {
    world.scope = scope;
    await holdCardBack();
    const status = shown();
    await waitFor(() => expect(status.current).toMatchObject({ state: 'held', pending: 1 }));
    expect(status.current?.heldFor).toBeUndefined();
  });

  it('names the role for one that may push nothing', async () => {
    world.scope = 'none';
    await holdCardBack();
    const status = shown();
    await waitFor(() => expect(status.current).toEqual({ state: 'unbound', heldFor: 'role', pending: 1 }));
  });

  it('keeps the driver\'s own state while there is one, and counts the card with it', async () => {
    world.driver = { state: 'offline', pending: 2 };
    await holdCardBack();
    const status = shown();
    await waitFor(() => expect(status.current).toEqual({ state: 'offline', pending: 3 }));
  });

  it('a refused change of the board is still what is said', async () => {
    await kit.writeCard({ title: 'Refused' });
    await kit.store.transact(async (tx) => {
      for (const event of await tx.pending()) await tx.deadLetter(event.eventId, 'canvas_object_invalid', AT);
    });
    await holdCardBack();
    const status = shown();
    await waitFor(() => expect(status.current).toEqual({ state: 'unbound', heldFor: 'refusal', pending: 1 }));
  });

  it('regression: the status follows a card that is held back, and one that is sent, though the driver says nothing new', async () => {
    const status = shown();
    await waitFor(() => expect(status.current).toEqual({ state: 'idle', pending: 0 }));
    await act(holdCardBack);
    await waitFor(() => expect(status.current).toEqual({ state: 'held', pending: 1 }));
    await act(async () => { await kit.queue.drain(); await kit.driver.syncNow(); });
    await waitFor(() => expect(status.current).toEqual({ state: 'idle', pending: 0 }));
  });
});

describe('a board whose upload has just finished', () => {
  it.each(['all', 'boards'])('regression: is not called saved before the driver has sent it, for a role that pushes %s', async (scope) => {
    world.scope = scope;
    await holdCardBack();
    const seen: Array<string | undefined> = [];
    const status = renderHook(() => {
      const current = useStudioSyncStatus(kit.boardId);
      seen.push(current?.state);
      return current;
    }).result;
    await waitFor(() => expect(status.current).toMatchObject({ state: 'held', pending: 1 }));

    // The manifest and its card are queued: what the board says next is the driver's to tell.
    await act(async () => { await kit.queue.drain(); await new Promise((resolve) => { setTimeout(resolve, 300); }); });
    expect(status.current).toMatchObject({ state: 'held', pending: 1 });
    expect(new Set(seen)).toEqual(new Set([undefined, 'held']));

    await act(async () => { await kit.driver.syncNow(); });
    await waitFor(() => expect(status.current).toMatchObject({ state: 'idle', pending: 0 }));
  });

  it('an ordinary edit is the driver\'s to tell', async () => {
    world.scope = 'boards';
    const status = shown();
    await waitFor(() => expect(status.current).toMatchObject({ state: 'idle', pending: 0 }));
    await act(async () => { await kit.writeCard({ title: 'Edited' }); await new Promise((resolve) => { setTimeout(resolve, 300); }); });
    expect(status.current).toMatchObject({ state: 'idle', pending: 0 });
  });

  it('regression: a refused change is said although another write of the board is still waiting', async () => {
    await kit.writeCard({ title: 'Refused' });
    await kit.store.transact(async (tx) => {
      for (const event of await tx.pending()) await tx.deadLetter(event.eventId, 'canvas_object_invalid', AT);
    });
    await kit.writeCard({ title: 'Edited' });
    world.driver = { state: 'idle', pending: 1 };
    const status = shown();
    await waitFor(() => expect(status.current).toEqual({ state: 'unbound', heldFor: 'refusal', pending: 1 }));
  });
});
