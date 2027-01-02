// @vitest-environment jsdom
/** regression: the place a guest gave a draft on the World's ground goes with it to the workspace it is claimed into. */
import { indexedDB } from 'fake-indexeddb';
import { UNBOUND_DESTINATION, type EntityDestination } from '@builderforce/local-first';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { ACCOUNT, boardOf, openTestBlobs, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';

const world = vi.hoisted(() => ({ runtime: undefined as unknown, destination: { kind: 'unbound' } as EntityDestination, setWorldArea: vi.fn(), report: vi.fn() }));

vi.mock('@/lib/brain', () => ({ NEW_CHAT_MODE: 'chat', normalizeChatMode: (mode: unknown) => (mode === 'work' ? 'work' : 'chat') }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { list: vi.fn(), setWorldArea: world.setWorldArea } }));
vi.mock('@/lib/auth', () => ({
  getStoredTenant: () => (world.destination.kind === 'bound' ? { id: 'tenant-1' } : null),
  getStoredTenantToken: () => (world.destination.kind === 'bound' ? 'token' : null),
  getStoredUser: () => null,
  AUTH_API_URL: 'https://api.example.com',
}));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => world.runtime }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: world.report }));

const { claimPendingDrafts, subscribeAreaCarried, updateLocalCreationSession } = await import('./pendingWork');

const AREA = { x: 66, y: 0, w: 14, h: 10, hue: 20 };
const open: Array<{ close(): void }> = [];

/** A guest's board with a place on the ground, on a device whose server takes a board when it is told to. */
async function placedDraft(worldArea: typeof AREA | { off: true } | null = AREA) {
  const db = `area-${uuid()}`, store = openTestStore(indexedDB, db), blobs = openTestBlobs(indexedDB, `${db}-blobs`);
  open.push(store, blobs);
  const ctx = testContext(store), listeners = new Set<() => void>(), boardId = uuid();
  const driver = { trigger: vi.fn(), subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; } };
  world.runtime = { store, ctx, blobs, deviceId: 'device-a', driver };
  await createBoard(ctx, { boardId, destination: UNBOUND_DESTINATION, header: { title: 'Guest' }, board: boardOf([sticky(uuid(), 0)]) });
  await updateLocalCreationSession(boardId, { worldArea });
  return {
    boardId,
    accept: async () => {
      const { destination } = (await readBoard(store, boardId))!;
      await vi.waitFor(() => expect(listeners.size).toBeGreaterThan(0));
      await store.transact((tx) => tx.putMapping({ destination, entityType: 'canvas-board', clientEntityId: boardId, serverId: boardId, serverVersion: 1 }));
      for (const listener of [...listeners]) listener();
    },
    owed: async () => (await readBoard(store, boardId))!.header.payload.worldArea ?? null,
  };
}

beforeEach(() => {
  world.destination = UNBOUND_DESTINATION;
  world.report.mockReset();
  world.setWorldArea.mockReset().mockImplementation(async (id: string, worldArea: unknown) => ({ id, worldArea }));
});
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

it('regression: the workspace is asked once it has the board, and the device then owes nothing', async () => {
  const { boardId, accept, owed } = await placedDraft(), carried = vi.fn(), stop = subscribeAreaCarried(carried);
  world.destination = ACCOUNT;
  expect((await claimPendingDrafts()).claimed.map(({ sessionId }) => sessionId)).toEqual([boardId]);
  expect(world.setWorldArea).not.toHaveBeenCalled();
  await accept();
  await vi.waitFor(() => expect(carried).toHaveBeenCalledTimes(1));
  expect(world.setWorldArea.mock.calls).toEqual([[boardId, AREA, true]]);
  expect(await owed()).toBeNull();
  stop();
});

it('regression: a place that could not be handed over is reported, and handed over at the next claim', async () => {
  const { boardId, accept, owed } = await placedDraft();
  world.setWorldArea.mockRejectedValueOnce(new Error('offline'));
  world.destination = ACCOUNT;
  await claimPendingDrafts();
  await accept();
  await vi.waitFor(() => expect(world.report).toHaveBeenCalledWith('pendingWork.area', expect.any(Error)));
  expect(await owed()).toEqual(AREA);
  await claimPendingDrafts();
  await vi.waitFor(async () => expect(await owed()).toBeNull());
  expect(world.setWorldArea).toHaveBeenLastCalledWith(boardId, AREA, true);
});

it('where the workspace has no free ground, the draft has no place of its own any more', async () => {
  const { accept, owed } = await placedDraft();
  world.setWorldArea.mockRejectedValue(Object.assign(new Error('full'), { status: 409, code: 'session_ground_full' }));
  world.destination = ACCOUNT;
  await claimPendingDrafts();
  await accept();
  await vi.waitFor(async () => expect(await owed()).toBeNull());
  expect(world.report).not.toHaveBeenCalled();
});

it('a draft nobody placed asks for no place', async () => {
  await placedDraft(null);
  world.destination = ACCOUNT;
  expect((await claimPendingDrafts()).claimed).toHaveLength(1);
  expect(world.setWorldArea).not.toHaveBeenCalled();
});
