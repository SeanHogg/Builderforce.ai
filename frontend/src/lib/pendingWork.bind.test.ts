// @vitest-environment jsdom
/** Design §7: signing in BINDS a board built before sign-in — one transaction, then the driver sends it; never an HTTP claim. */
import { indexedDB } from 'fake-indexeddb';
import { UNBOUND_DESTINATION, type EntityDestination } from '@builderforce/local-first';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { ACCOUNT, boardOf, openTestBlobs, openTestStore, sticky, testContext, uuid } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';

const world = vi.hoisted(() => ({
  runtime: undefined as unknown,
  destination: { kind: 'unbound' } as EntityDestination,
  claim: vi.fn(),
  token: 'token',
  tenantId: 'tenant-1',
  user: null as null | { id: string },
}));

vi.mock('@/lib/brain', () => ({ NEW_CHAT_MODE: 'chat', normalizeChatMode: (mode: unknown) => (mode === 'work' ? 'work' : 'chat') }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { claim: world.claim, list: vi.fn() } }));
vi.mock('@/lib/auth', () => ({
  getStoredTenant: () => (world.destination.kind === 'bound' ? { id: world.tenantId } : null),
  getStoredTenantToken: () => (world.destination.kind === 'bound' ? world.token : null),
  getStoredUser: () => world.user,
  AUTH_API_URL: 'https://api.example.com',
}));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => world.runtime }));

const { bindLocalBoard, claimPendingDrafts, whenBoardAccepted } = await import('./pendingWork');

const open: Array<{ close(): void }> = [];
let trigger: ReturnType<typeof vi.fn>;

async function guestBoard(title = 'Guest') {
  const db = `pending-${uuid()}`;
  const store = openTestStore(indexedDB, db);
  const blobs = openTestBlobs(indexedDB, `${db}-blobs`);
  open.push(store, blobs);
  const ctx = testContext(store);
  trigger = vi.fn();
  world.runtime = { store, ctx, blobs, deviceId: 'device-a', driver: { trigger } };
  const boardId = uuid();
  await createBoard(ctx, { boardId, destination: UNBOUND_DESTINATION, header: { title }, board: boardOf([sticky(uuid(), 0)]) });
  return { store, boardId };
}

beforeEach(() => { world.destination = UNBOUND_DESTINATION; world.token = 'token'; world.tenantId = 'tenant-1'; world.user = null; world.claim.mockReset(); sessionStorage.clear(); });
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

describe('bindLocalBoard', () => {
  it('binds the board to the workspace in the store and asks the driver to send it — no HTTP claim', async () => {
    const { store, boardId } = await guestBoard('My board');
    world.destination = ACCOUNT;

    const claimed = await bindLocalBoard(boardId);

    expect(claimed).toEqual({ localSessionId: boardId, sessionId: boardId, title: 'My board' });
    expect(world.claim).not.toHaveBeenCalled();
    expect(trigger).toHaveBeenCalledTimes(1);
    expect((await readBoard(store, boardId))!.destination).toMatchObject({ kind: 'bound', tenantId: ACCOUNT.tenantId });
    expect((await store.read((tx) => tx.pending())).length).toBeGreaterThan(0);
  });

  it('is a no-op the second time: a retry after a crash cannot enqueue the board twice', async () => {
    const { store, boardId } = await guestBoard();
    world.destination = ACCOUNT;
    await bindLocalBoard(boardId);
    const owed = (await store.read((tx) => tx.pending())).length;

    await expect(bindLocalBoard(boardId)).resolves.toBeNull();
    expect((await store.read((tx) => tx.pending())).length).toBe(owed);
  });

  const RENAME = JSON.stringify({ previous: 'Guest', title: 'Renamed' });
  const renameKey = (owner: string, boardId: string) => `builderforce:create:rename:${owner}:${boardId}`;

  it('regression: a guest\'s interrupted rename is the person\'s once their board is bound, with nothing listening for binds', async () => {
    const { boardId } = await guestBoard();
    sessionStorage.setItem(renameKey('guest', boardId), RENAME);
    sessionStorage.setItem(renameKey('guest', 'another-board'), RENAME);
    world.destination = ACCOUNT;
    world.user = { id: 'me' };
    await bindLocalBoard(boardId);
    expect(sessionStorage.getItem(renameKey('tenant-1:me', boardId))).toBe(RENAME);
    expect(sessionStorage.getItem(renameKey('guest', boardId))).toBeNull();
    expect(sessionStorage.getItem(renameKey('guest', 'another-board'))).toBe(RENAME);
  });

  it('regression: the rename goes to the workspace and person that were bound, not to those current when the bind ends', async () => {
    const { store, boardId } = await guestBoard();
    sessionStorage.setItem(renameKey('guest', boardId), RENAME);
    world.destination = ACCOUNT;
    world.user = { id: 'me' };
    const binding = bindLocalBoard(boardId);
    world.tenantId = 'tenant-2';
    world.user = { id: 'them' };
    await binding;
    expect((await readBoard(store, boardId))!.destination).toMatchObject({ kind: 'bound', tenantId: 'tenant-1' });
    expect(sessionStorage.getItem(renameKey('tenant-1:me', boardId))).toBe(RENAME);
    expect(Object.keys(sessionStorage).filter((key) => key.includes(':rename:'))).toEqual([renameKey('tenant-1:me', boardId)]);
  });

  it('does nothing without a workspace: the board stays unbound on the device', async () => {
    const { store, boardId } = await guestBoard();
    await expect(bindLocalBoard(boardId)).resolves.toBeNull();
    expect((await readBoard(store, boardId))!.destination).toEqual(UNBOUND_DESTINATION);
    expect(trigger).not.toHaveBeenCalled();
  });

  it('resolves null for a board the device does not hold', async () => {
    await guestBoard();
    world.destination = ACCOUNT;
    await expect(bindLocalBoard(uuid())).resolves.toBeNull();
  });
});

describe('whenBoardAccepted', () => {
  it('regression: answers no at once for a role whose work is never sent, and the board is bound to them all the same', async () => {
    const { store, boardId } = await guestBoard();
    world.destination = ACCOUNT;
    world.token = `h.${btoa(JSON.stringify({ tid: ACCOUNT.tenantId, role: 'viewer' }))}.s`;
    // Bound, not left unbound: an unbound board is the next account's to claim on a shared browser.
    await bindLocalBoard(boardId);
    expect((await readBoard(store, boardId))!.destination).toMatchObject({ kind: 'bound', tenantId: ACCOUNT.tenantId });

    trigger.mockClear();
    await expect(whenBoardAccepted(boardId)).resolves.toBe(false);
    expect(trigger).not.toHaveBeenCalled();
  });

  it('regression: a contributor\'s board is sent, and the answer comes once the server has it', async () => {
    const { store, boardId } = await guestBoard();
    world.destination = ACCOUNT;
    world.token = `h.${btoa(JSON.stringify({ tid: ACCOUNT.tenantId, role: 'contributor' }))}.s`;
    await bindLocalBoard(boardId);
    const { destination } = (await readBoard(store, boardId))!;
    let published = (): void => undefined;
    const runtime = world.runtime as { driver: object };
    runtime.driver = { trigger, subscribe: (listener: () => void) => { published = listener; return () => undefined; } };

    trigger.mockClear();
    const accepted = whenBoardAccepted(boardId);
    await vi.waitFor(() => expect(trigger).toHaveBeenCalledTimes(1));
    await store.transact((tx) => tx.putMapping({ destination, entityType: 'canvas-board', clientEntityId: boardId, serverId: boardId, serverVersion: 1 }));
    published();
    await expect(accepted).resolves.toBe(true);
  });
});

describe('claimPendingDrafts', () => {
  it('binds every board the device holds unbound and reports them, newest first', async () => {
    const { store, boardId } = await guestBoard('First');
    world.destination = ACCOUNT;
    // The list verb reads the same runtime; here it is the one board.
    const result = await claimPendingDrafts();
    expect(result.failed).toBe(0);
    expect(result.claimed.map((draft) => draft.sessionId)).toEqual([boardId]);
    expect((await readBoard(store, boardId))!.destination).toMatchObject({ kind: 'bound', tenantId: ACCOUNT.tenantId });
  });
});
