// @vitest-environment jsdom
/** The Studio's boards on this device: created locally FIRST (no server, no `local-` fallback), listed from the replica. */
import { indexedDB } from 'fake-indexeddb';
import { UNBOUND_DESTINATION, type EntityDestination } from '@builderforce/local-first';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT, AT, openTestBlobs, openTestLocks, openTestStore, sticky, testContext, uuid } from './boardTestkit';

const world = vi.hoisted(() => ({ runtime: undefined as unknown, destination: { kind: 'unbound' } as EntityDestination }));

vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => world.runtime }));
vi.mock('@/lib/auth', () => ({
  getStoredTenant: () => (world.destination.kind === 'bound' ? { id: 'tenant-1' } : null),
  getStoredTenantToken: () => (world.destination.kind === 'bound' ? 'token' : null),
  getStoredUser: () => null,
  AUTH_API_URL: 'https://api.example.com',
}));

// The verbs are reached through their one door, which hands the module its ports.
const studio = await import('@/lib/pendingWork');
const { bindStudioBoard, deletePutAwayDrafts } = await import('./studioBoards');
const { appendTimelineMessage, updateBoardHeader } = await import('./boardCommit');
const { openBoardSession } = await import('./boardSession');
const { keepDraft } = await import('./putAwayDrafts');
const { readBoard } = await import('./boardReplica');
const { syncedBoardPayload } = await import('./boardRecords');

const open: Array<{ close(): void }> = [];

function boot(): ReturnType<typeof testContext>['store'] {
  const db = `studio-${uuid()}`;
  const store = openTestStore(indexedDB, db);
  const blobs = openTestBlobs(indexedDB, `${db}-blobs`);
  open.push(store, blobs);
  world.runtime = { store, ctx: testContext(store), blobs, deviceId: 'device-a', driver: { trigger: vi.fn() } };
  return store;
}

beforeEach(() => { world.destination = UNBOUND_DESTINATION; localStorage.clear(); });
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

describe('createLocalCreationSession', () => {
  it('hands back an id at once and has written the board by the time it is awaited', async () => {
    const store = boot();
    const id = studio.createLocalCreationSession('A habit tracker');
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(id.startsWith('local-')).toBe(false);

    await studio.awaitBoardCreated(id);
    const replica = (await readBoard(store, id))!;
    expect(replica.header.payload).toMatchObject({ title: 'A habit tracker', initialPrompt: 'A habit tracker' });
    expect(replica.timeline.map((message) => message.body)).toEqual(['A habit tracker']);
    expect(replica.board.nodes.map((node) => node.data.kind)).toEqual(['chat']);
  });

  it('files a guest board unbound and a signed-in person\'s board under the workspace, with no server call', async () => {
    const store = boot();
    const guest = studio.createLocalCreationSession('guest');
    await studio.awaitBoardCreated(guest);
    expect((await readBoard(store, guest))!.destination).toEqual(UNBOUND_DESTINATION);
    expect(await store.read((tx) => tx.pending())).toEqual([]);

    world.destination = ACCOUNT;
    const mine = studio.createLocalCreationSession('mine');
    await studio.awaitBoardCreated(mine);
    expect((await readBoard(store, mine))!.destination).toMatchObject({ kind: 'bound', tenantId: ACCOUNT.tenantId });
    // Journaled in the same transaction: the board, its Brain card and the opening message are owed to the server.
    expect((await store.read((tx) => tx.pending())).length).toBeGreaterThanOrEqual(3);
  });
});

describe('the device\'s board lists', () => {
  it('separates the boards sign-in can bind from the workspace\'s own', async () => {
    boot();
    const guest = studio.createLocalCreationSession('guest');
    world.destination = ACCOUNT;
    const mine = studio.createLocalCreationSession('mine');

    expect((await studio.listLocalCreationSessions()).map((entry) => entry.sessionId)).toEqual([guest]);
    expect((await studio.listWorkspaceBoards()).map((entry) => entry.sessionId)).toEqual([mine]);
  });

  it('regression: one refresh loads the store once for both lists, ties included', async () => {
    const store = boot();
    world.destination = ACCOUNT;
    const mine = studio.createLocalCreationSession('mine', undefined, { id: 7, name: 'Apollo' });
    await studio.awaitBoardCreated();
    const read = vi.spyOn(store, 'read');
    const [drafts, workspace] = await Promise.all([studio.listPendingDrafts(), studio.listWorkspaceBoards()]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(drafts).toEqual([]);
    expect(workspace).toMatchObject([{ sessionId: mine, projectIds: [7] }]);
  });

  it('regression: a list asked for after a write does not join a load from before it', async () => {
    const store = boot();
    const id = studio.createLocalCreationSession('Before');
    await studio.awaitBoardCreated();
    const readStore = store.read.bind(store) as (work: unknown) => Promise<unknown>;
    let finish: () => void = () => undefined;
    const held = new Promise<void>((resolve) => { finish = resolve; });
    const read = vi.spyOn(store, 'read').mockImplementationOnce((async (work: unknown) => { const rows = await readStore(work); await held; return rows; }) as never);
    const early = studio.listPendingDrafts();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));

    await studio.updateLocalCreationSession(id, { title: 'After' });
    expect(await studio.listPendingDrafts()).toMatchObject([{ title: 'After' }]);
    finish();
    await early;
  });

  it('keeps an offline rename and folder when a role refresh commits concurrently', async () => {
    const store = boot();
    const id = studio.createLocalCreationSession('draft');
    await Promise.all([
      studio.updateLocalCreationSession(id, { title: 'Retained', folder: 'Plans' }),
      studio.updateLocalCreationSession(id, { role: 'viewer' }),
    ]);
    expect(await studio.listLocalCreationSessions()).toMatchObject([{ sessionId: id, title: 'Retained', folder: 'Plans' }]);
    expect((await readBoard(store, id))?.header.payload).toMatchObject({ role: 'viewer' });
  });

  it('regression: the area a draft was given is kept with it and never sent', async () => {
    const store = boot(), worldArea = { x: 60, y: 0, w: 14, h: 10, hue: 20 };
    const id = studio.createLocalCreationSession('draft');
    await studio.updateLocalCreationSession(id, { worldArea });
    expect(await studio.listPendingDrafts()).toMatchObject([{ sessionId: id, worldArea }]);
    const { payload } = (await readBoard(store, id))!.header;
    expect(payload).toMatchObject({ worldArea });
    expect(syncedBoardPayload(payload)).not.toHaveProperty('worldArea');
  });

  it('regression: a draft that is put away is in no list and comes back whole', async () => {
    const store = boot();
    const id = studio.createLocalCreationSession('draft');
    expect(await studio.updateLocalCreationSession(id, { putAway: true })).toBeUndefined();
    expect(await studio.listPendingDrafts()).toEqual([]);
    expect(syncedBoardPayload((await readBoard(store, id))!.header.payload)).not.toHaveProperty('putAway');

    await studio.updateLocalCreationSession(id, { putAway: false });
    expect(await studio.listPendingDrafts()).toMatchObject([{ sessionId: id }]);
    expect((await studio.readLocalCreationSession(id))?.nodes).toHaveLength(1);
  });

  describe('a draft that was put away', () => {
    const DAY = 24 * 60 * 60 * 1000;
    let locks: ReturnType<typeof openTestLocks>;
    beforeEach(() => {
      locks = openTestLocks();
      Object.defineProperty(navigator, 'locks', { configurable: true, value: locks });
    });
    afterEach(() => { Reflect.deleteProperty(navigator, 'locks'); });
    /** Put away by a page that is closed since: the browser ended what it held. */
    const putAwayEarlier = async (store: ReturnType<typeof boot>) => {
      const id = studio.createLocalCreationSession('draft');
      await studio.updateLocalCreationSession(id, { putAway: true });
      locks.held.clear();
      expect(await readBoard(store, id)).toBeDefined();
      return id;
    };

    it('regression: another page that starts does not delete it within a day, and deletes it after that, and no other', async () => {
      const store = boot();
      const id = await putAwayEarlier(store), kept = studio.createLocalCreationSession('kept');
      await studio.clearPutAwayDrafts();
      await deletePutAwayDrafts(Date.now() + DAY / 2);
      expect(await readBoard(store, id)).toBeDefined();
      await deletePutAwayDrafts(Date.now() + DAY);
      expect(await readBoard(store, id)).toBeUndefined();
      expect(await readBoard(store, kept)).toBeDefined();
    });

    it('regression: however long ago, it stays while the page that put it away is open, and after it came back', async () => {
      const store = boot();
      const id = studio.createLocalCreationSession('draft');
      await studio.updateLocalCreationSession(id, { putAway: true });
      await deletePutAwayDrafts(Date.now() + 30 * DAY);
      expect(await readBoard(store, id)).toBeDefined();
      await studio.updateLocalCreationSession(id, { putAway: false });
      await vi.waitFor(() => expect(locks.held.size).toBe(0));
      await deletePutAwayDrafts(Date.now() + 30 * DAY);
      expect(await studio.listPendingDrafts()).toMatchObject([{ sessionId: id }]);
    });

    it.each<[string, (store: ReturnType<typeof boot>, id: string) => Promise<unknown>]>([
      ['an object', async (store, id) => {
        const replica = (await readBoard(store, id))!, session = openBoardSession(testContext(store, 'device-b'), replica, false);
        await session.commit({ board: { nodes: [...replica.board.nodes, sticky(uuid(), 0)], edges: [] }, timeline: [] });
        session.dispose();
      }],
      ['a message', (store, id) => appendTimelineMessage(testContext(store, 'device-b'), id, { clientMessageId: 'later', role: 'user', body: 'More', createdAt: AT })],
      ['a name', (store, id) => updateBoardHeader(testContext(store, 'device-b'), id, { title: 'Kept' })],
    ])('regression: %s put on it in another page brings it back: it is listed again, and not deleted', async (_what, work) => {
      const store = boot();
      const id = await putAwayEarlier(store);
      await work(store, id);
      expect((await readBoard(store, id))!.header.payload.putAway).toBeNull();
      await deletePutAwayDrafts(Date.now() + 30 * DAY);
      expect(await studio.listPendingDrafts()).toMatchObject([{ sessionId: id }]);
    });

    it('regression: one that is only looked at stays put away, and is not deleted while a page has it open', async () => {
      const store = boot();
      const id = await putAwayEarlier(store), letGo = await keepDraft(id);
      await updateBoardHeader(testContext(store, 'device-b'), id, { viewport: { x: 1, y: 2, zoom: 1 } });
      await deletePutAwayDrafts(Date.now() + 30 * DAY);
      expect(await readBoard(store, id)).toBeDefined();
      expect(await studio.listPendingDrafts()).toEqual([]);
      letGo();
      await vi.waitFor(() => expect(locks.held.size).toBe(0));
      await deletePutAwayDrafts(Date.now() + 30 * DAY);
      expect(await readBoard(store, id)).toBeUndefined();
    });

    it('regression: what its header says under the lock counts, not the list read before', async () => {
      const store = boot();
      const id = await putAwayEarlier(store), request = locks.request;
      locks.request = async (...args) => {
        await updateBoardHeader(testContext(store, 'device-b'), id, { title: 'Kept' });
        return request(...args);
      };
      await deletePutAwayDrafts(Date.now() + 30 * DAY);
      expect(await studio.listPendingDrafts()).toMatchObject([{ sessionId: id, title: 'Kept' }]);
    });

    it('regression: one that a workspace takes in is put away no more, and a workspace\'s board is never deleted here', async () => {
      const store = boot();
      const id = await putAwayEarlier(store);
      await bindStudioBoard(id, ACCOUNT);
      expect((await readBoard(store, id))!.header.payload.putAway).toBeNull();
      const owed = (await store.read((tx) => tx.pending())).length;
      // As a record from before says it.
      await updateBoardHeader(testContext(store), id, { putAway: true });
      await deletePutAwayDrafts(Date.now() + 30 * DAY);
      expect(await readBoard(store, id)).toBeDefined();
      expect(await store.read((tx) => tx.pending())).toHaveLength(owed);
    });

    it('regression: where pages cannot know of each other nothing is deleted', async () => {
      const store = boot();
      const id = await putAwayEarlier(store);
      Reflect.deleteProperty(navigator, 'locks');
      await deletePutAwayDrafts(Date.now() + 30 * DAY);
      expect(await readBoard(store, id)).toBeDefined();
    });
  });

  it('renames and files a board through its header, and removes it with its checkpoints', async () => {
    boot();
    const id = studio.createLocalCreationSession('draft');
    await studio.updateLocalCreationSession(id, { title: '  Roadmap  ', folder: 'Plans' });
    expect(await studio.listLocalCreationSessions()).toMatchObject([{ sessionId: id, title: 'Roadmap', folder: 'Plans' }]);

    localStorage.setItem(`builderforce:create:${id}:checkpoints`, '{}');
    await studio.removeLocalCreationSession(id);
    expect(localStorage.getItem(`builderforce:create:${id}:checkpoints`)).toBeNull();
    expect(await studio.listLocalCreationSessions()).toEqual([]);
  });

  it('folds source boards into the target and removes them', async () => {
    boot();
    const target = studio.createLocalCreationSession('target');
    const source = studio.createLocalCreationSession('source');
    const merged = await studio.mergeLocalCreationSessions(target, [source]);
    expect(merged?.nodes.length).toBe(2);
    expect((await studio.listLocalCreationSessions()).map((entry) => entry.sessionId)).toEqual([target]);
    expect((await studio.readLocalCreationSession(target))?.nodes.length).toBe(2);
  });

  it('creates a board the device does not hold on its first write, and the edits after it survive a reload', async () => {
    // A room joiner, a failed create, an old link whose import failed: the canvas opens with no replica.
    const store = boot();
    const id = uuid();
    const first = sticky(uuid(), 0);
    await studio.writeLocalCreationSession(id, { title: 'Joined', nodes: [first], edges: [], timeline: [] });
    await studio.writeLocalCreationSession(id, { nodes: [first, sticky(uuid(), 200)], edges: [], timeline: [] });

    // "Reload": nothing in memory but the store.
    const reloaded = (await readBoard(store, id))!;
    expect(reloaded.header.payload.title).toBe('Joined');
    expect(reloaded.board.nodes).toHaveLength(2);
  });
});
