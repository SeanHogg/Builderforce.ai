// @vitest-environment jsdom
import { indexedDB } from 'fake-indexeddb';
import { createPlatformPolicy, UNBOUND_DESTINATION, type EntityDestination } from '@builderforce/local-first';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createBoard } from '@/domains/canvas/infrastructure/localFirst/boardCommit';
import { readBoard } from '@/domains/canvas/infrastructure/localFirst/boardReplica';
import { ACCOUNT, boardOf, createFakeBoardServer, openTestBlobs, openTestStore, sticky, testContext, uuid, type FakeBoardServer } from '@/domains/canvas/infrastructure/localFirst/boardTestkit';

/* regression: a folder that was only looked at left an empty session, and a claim could lose what another panel had on the same draft. */

const world = vi.hoisted(() => ({ runtime: undefined as unknown, destination: { kind: 'unbound' } as { kind: string }, report: vi.fn() }));
vi.mock('@/lib/brain', () => ({ NEW_CHAT_MODE: 'chat', normalizeChatMode: (mode: unknown) => (mode === 'work' ? 'work' : 'chat') }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { claim: vi.fn(), list: vi.fn() } }));
vi.mock('@/lib/auth', () => ({
  getStoredTenant: () => (world.destination.kind === 'bound' ? { id: 'tenant-1' } : null),
  getStoredTenantToken: () => (world.destination.kind === 'bound' ? 'token' : null),
  getStoredUser: () => null,
  AUTH_API_URL: 'https://api.example.com',
}));
vi.mock('@/lib/localFirst/studioRuntime', () => ({ getStudioRuntime: async () => world.runtime }));
vi.mock('@/lib/localFirst/reportLocalFirstFailure', () => ({ reportLocalFirstFailure: world.report }));

import { UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';
import { listBoardConflicts } from '@/domains/canvas/infrastructure/localFirst/boardConflicts';
import { reconcileBoard } from '@/domains/canvas/infrastructure/localFirst/boardOpen';
import { boardRefusal, isBoardAccepted } from '@/domains/canvas/infrastructure/localFirst/boardSyncOutcome';
import { isUntouchedDraft } from '@/domains/canvas/infrastructure/localFirst/hostDrafts';
import { createPullBoardSource } from '@/domains/canvas/infrastructure/localFirst/pullBoardSource';
import { createWebSyncDriver } from './localFirst/webSyncDriver';
import { createWebSyncLease } from './localFirst/webSyncLease';
import { openLocalDraft } from './localDrafts';
import { awaitBoardCreated, claimPendingDrafts, listPendingDrafts, listWorkspaceBoards, studioDestination, updateLocalCreationSession, writeLocalCreationSession } from './pendingWork';

const open: Array<{ close(): void }> = [];

/** One panel's own storage; `select` makes it the one the verbs work on. */
function device(deviceId = 'device-a') {
  const db = `draft-${uuid()}`;
  const store = openTestStore(indexedDB, db, deviceId), blobs = openTestBlobs(indexedDB, `${db}-blobs`);
  open.push(store, blobs);
  const ctx = testContext(store, deviceId);
  const select = () => { world.runtime = { store, ctx, blobs, deviceId, driver: { trigger: vi.fn() } }; };
  select();
  const draft = (boardId: string, nodes: ReturnType<typeof sticky>[], title = 'Draft') => createBoard(ctx, { boardId, destination: UNBOUND_DESTINATION, header: { title }, board: boardOf(nodes) });
  return { store, ctx, select, draft, deviceId };
}

async function push({ store, deviceId }: ReturnType<typeof device>, server: FakeBoardServer) {
  // The sync reads the clock itself for how long a refused write waits.
  vi.useFakeTimers({ toFake: ['Date'] });
  const driver = createWebSyncDriver({
    store, deviceId, destination: studioDestination, policy: createPlatformPolicy({ synchronize: true }), fetch: server.fetch, baseUrl: 'https://api.example',
    headers: { authorization: 'Bearer t' }, lease: createWebSyncLease({ deviceId, locks: null }), events: new EventTarget(), debounceMs: 0, report: world.report,
  });
  // A create the server already has is sent again as a change of it, and what waited for it follows once its wait is over.
  for (let round = 0; round < 3; round += 1) {
    await driver.syncNow();
    vi.setSystemTime(Date.now() + 3_600_000);
  }
  const { pending } = driver.status();
  driver.stop();
  vi.useRealTimers();
  return pending;
}

const signIn = () => { world.destination = ACCOUNT as EntityDestination; };

beforeEach(() => { world.destination = UNBOUND_DESTINATION; sessionStorage.clear(); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); for (const handle of open.splice(0)) handle.close(); vi.clearAllMocks(); });

it('regression: five folders that were only looked at leave nothing behind, signed out or after signing in', async () => {
  const { store } = device();
  for (let folder = 0; folder < 5; folder += 1) openLocalDraft(crypto.randomUUID());
  await awaitBoardCreated();
  expect(await listPendingDrafts()).toEqual([]);
  signIn();
  expect(await claimPendingDrafts()).toEqual({ claimed: [], failed: 0 });
  expect(await listWorkspaceBoards()).toEqual([]);
  expect(await store.read((tx) => tx.pending())).toEqual([]);
});

it('regression: a name given to a draft with nothing on it is stored at once, for no workspace, and the first save keeps it', async () => {
  const { store } = device();
  const id = crypto.randomUUID();
  expect(openLocalDraft(id)).toBe(id);
  await expect(updateLocalCreationSession(id, { title: ' Plans ' })).resolves.toBeUndefined();
  expect((await readBoard(store, id))!.header.payload.title).toBe('Plans');
  await updateLocalCreationSession(id, { mode: 'work' });
  const note = uuid();
  await writeLocalCreationSession(id, { nodes: [sticky(note, 0)], edges: [], timeline: [] });
  const board = (await readBoard(store, id))!;
  expect(board.destination).toEqual(UNBOUND_DESTINATION);
  expect(board.header.payload).toMatchObject({ title: 'Plans', mode: 'work' });
  expect(board.board.nodes.map((node) => node.id)).toEqual([note]);
  expect(isUntouchedDraft(id)).toBe(false);
});

it('regression: a folder or a mode given to a draft with nothing on it is stored, and a role alone stores nothing', async () => {
  const { store } = device();
  const [filed, moded, seen] = [openLocalDraft(crypto.randomUUID()), openLocalDraft(crypto.randomUUID()), openLocalDraft(crypto.randomUUID())];
  await updateLocalCreationSession(filed, { folder: 'Work' });
  await updateLocalCreationSession(moded, { mode: 'work' });
  await updateLocalCreationSession(seen, { role: 'owner' });
  expect((await readBoard(store, filed))!.header.payload).toEqual({ folder: 'Work' });
  expect((await readBoard(store, moded))!.header.payload).toEqual({ mode: 'work' });
  expect(await readBoard(store, seen)).toBeUndefined();
});

it('regression: a name and a first save given at the same moment are both kept, on one board', async () => {
  const { store } = device();
  const id = openLocalDraft(crypto.randomUUID()), note = uuid();
  await Promise.all([
    updateLocalCreationSession(id, { title: 'Plans' }),
    writeLocalCreationSession(id, { nodes: [sticky(note, 0)], edges: [], timeline: [] }),
  ]);
  const board = (await readBoard(store, id))!;
  expect(board.header.payload.title).toBe('Plans');
  expect(board.board.nodes.map((node) => node.id)).toEqual([note]);
});

it('regression: a draft with no more than a name the person gave it is claimed', async () => {
  device();
  const named = openLocalDraft(crypto.randomUUID());
  await updateLocalCreationSession(named, { title: 'Plans' });
  expect(isUntouchedDraft(named)).toBe(false);
  signIn();
  expect((await claimPendingDrafts()).claimed.map(({ sessionId }) => sessionId)).toEqual([named]);
});

it('regression: a draft already worked on is opened as it was left', async () => {
  const { store, draft } = device();
  const id = crypto.randomUUID();
  await draft(id, [sticky(uuid(), 0)], 'Mine');
  const before = (await readBoard(store, id))!;
  openLocalDraft(id);
  await awaitBoardCreated();
  expect((await readBoard(store, id))!.versions).toEqual(before.versions);
  expect(isUntouchedDraft(id)).toBe(false);
});

it('regression: what an earlier version kept under a name no workspace takes moves over, and a move that failed is tried again', async () => {
  const name = crypto.randomUUID();
  world.runtime = { get store() { throw new Error('store closed'); } };
  expect(openLocalDraft(`local-${name}`)).toBe(name);
  await awaitBoardCreated();
  expect(world.report).toHaveBeenCalled();

  const { store, draft } = device();
  await draft(`local-${name}`, [sticky(uuid(), 0, 'Kept')], 'Old');
  expect(openLocalDraft(`local-${name}`)).toBe(name);
  await awaitBoardCreated();
  const moved = (await readBoard(store, name))!;
  expect(moved.header.payload.title).toBe('Old');
  expect(moved.board.nodes.map((node) => node.data.title)).toContain('Kept');
  expect(await readBoard(store, `local-${name}`)).toBeUndefined();
});

it('regression: signing in takes the old drafts of every folder, under ids the workspace takes', async () => {
  const { draft } = device();
  const names = [crypto.randomUUID(), crypto.randomUUID()];
  for (const name of names) await draft(`local-${name}`, [sticky(uuid(), 0)]);
  signIn();
  const { claimed, failed } = await claimPendingDrafts();
  expect(failed).toBe(0);
  expect(claimed.map(({ sessionId }) => sessionId).sort()).toEqual([...names].sort());
  expect((await listWorkspaceBoards()).map(({ sessionId }) => sessionId).sort()).toEqual([...names].sort());
  expect(await listPendingDrafts()).toEqual([]);
});

it('regression: the claim leaves a draft with nothing on it where it is, and removes none', async () => {
  const { store, draft } = device();
  const empty = crypto.randomUUID(), worked = crypto.randomUUID();
  await draft(empty, [], UNNAMED_SESSION);
  await draft(worked, [sticky(uuid(), 0)]);
  signIn();
  expect((await claimPendingDrafts()).claimed.map(({ sessionId }) => sessionId)).toEqual([worked]);
  expect((await listPendingDrafts()).map(({ sessionId }) => sessionId)).toEqual([empty]);
  expect((await readBoard(store, empty))!.destination).toEqual(UNBOUND_DESTINATION);
  expect((await store.read((tx) => tx.pending())).some(({ operation }) => operation === 'delete')).toBe(false);
});

it.each([['the same name', 'Draft', 'Draft'], ['another name', 'Renamed', 'Renamed'], ['a name nobody gave it', UNNAMED_SESSION, 'Draft']])('regression: what two panels had on one draft is all in the one session, the second with %s', async (_case, title, kept) => {
  const server = createFakeBoardServer();
  const id = crypto.randomUUID(), [mine, other] = [uuid(), uuid()];
  const first = device('device-a'), second = device('device-b');
  await first.draft(id, [sticky(mine, 0)]);
  await second.draft(id, [sticky(other, 200)], title);
  signIn();
  for (const panel of [first, second]) {
    panel.select();
    expect((await claimPendingDrafts()).claimed).toHaveLength(1);
    expect(await push(panel, server)).toBe(0);
  }
  expect(server.snapshot(id).graph.objects.map((object) => object.id).sort()).toEqual([mine, other].sort());
  expect(server.entity('canvas-board', id)).toMatchObject({ deleted: false, payload: { title: kept } });
});

type Panel = ReturnType<typeof device>;

/** What a person does to one draft on a panel: a note put on it, then the changes of its name, folder or mode, one after another. */
async function work(panel: Panel, id: string, note: string | null, ...patches: Parameters<typeof updateLocalCreationSession>[1][]) {
  panel.select();
  openLocalDraft(id);
  if (note) await writeLocalCreationSession(id, { nodes: [sticky(note, 0)], edges: [], timeline: [] });
  for (const patch of patches) await updateLocalCreationSession(id, patch);
}
const headerOn = async ({ store }: Panel, id: string) => (await readBoard(store, id))!.header.payload;
/** The panel reads the workspace's board in, as an open board does. */
const readIn = async ({ store }: Panel, id: string, server: FakeBoardServer) =>
  reconcileBoard({ store, destination: studioDestination(), source: createPullBoardSource({ transport: server.transport, destination: studioDestination() }), report: world.report }, id, await readBoard(store, id));

/** Two panels of one person, signed in, on the draft of one folder; what the second does to it never was told the first's. */
function twoPanels(server = createFakeBoardServer()) {
  signIn();
  return { server, id: crypto.randomUUID(), first: device('device-a'), second: device('device-b') };
}

it.each([['untouched', null], ['with a note on it', uuid()]])('regression: a mode set on an unnamed draft (%s) keeps the name the other panel gave it, and never shows a false one', async (_case, note) => {
  const { server, id, first, second } = twoPanels();
  await work(first, id, null, { title: 'Budget' });
  expect(await push(first, server)).toBe(0);
  await work(second, id, note);
  // The note is sent, and the creation nobody named is given up, before the mode is set and before anything is read in.
  if (note) expect(await push(second, server)).toBe(0);
  await work(second, id, null, { mode: 'work' });
  expect(await headerOn(second, id)).toEqual({ mode: 'work' });
  expect(await push(second, server)).toBe(0);
  expect(server.entity('canvas-board', id)).toMatchObject({ version: 2, payload: { title: 'Budget', mode: 'work' } });
  await readIn(second, id, server);
  expect(await headerOn(second, id)).toMatchObject({ title: 'Budget', mode: 'work' });
});

it('regression: a name given after the draft was made is not asked about by a panel that gave none', async () => {
  const { server, id, first, second } = twoPanels();
  const [mine, other] = [uuid(), uuid()];
  await work(first, id, mine, { title: 'Budget' });
  await push(first, server);
  expect(server.entity('canvas-board', id)).toMatchObject({ version: 2 });
  await work(second, id, other);
  expect(await push(second, server)).toBe(0);
  await readIn(second, id, server);
  expect(await listBoardConflicts(second.store, id)).toEqual([]);
  expect(await headerOn(second, id)).toMatchObject({ title: 'Budget' });
  expect(server.snapshot(id).graph.objects.map((object) => object.id).sort()).toEqual([mine, other].sort());
});

it('regression: notes and a mode on an unnamed draft ask nothing over a session somebody has named since', async () => {
  const { server, id, first, second } = twoPanels();
  const [mine, other] = [uuid(), uuid()];
  await work(first, id, mine, { title: 'Budget' });
  await push(first, server);
  await work(second, id, other, { mode: 'work' });
  expect(await push(second, server)).toBe(0);
  expect(server.entity('canvas-board', id)!.payload).toMatchObject({ title: 'Budget', mode: 'work' });
  expect(server.snapshot(id).graph.objects.map((object) => object.id).sort()).toEqual([mine, other].sort());
  await readIn(second, id, server);
  expect(await listBoardConflicts(second.store, id)).toEqual([]);
});

/** An unnamed draft with a note on it, sent to a workspace where its session was deleted meanwhile. */
async function noteOverDeletedSession(oldApi: boolean) {
  const { server, id, first, second } = twoPanels(createFakeBoardServer({ oldApi }));
  const note = uuid();
  await work(first, id, uuid());
  await push(first, server);
  Object.assign(server.entity('canvas-board', id)!, { deleted: true, version: 2 });
  await work(second, id, note);
  await push(second, server);
  expect((await readBoard(second.store, id))!.board.nodes.map((node) => node.id)).toEqual([note]);
  expect(server.entity('canvas-object', note)).toBeUndefined();
  return { id, store: second.store };
}

it('regression: notes over a session deleted in the workspace stay on the device, and the session is known to be deleted', async () => {
  const { id, store } = await noteOverDeletedSession(false);
  expect(await isBoardAccepted(store, id, studioDestination())).toBe(false);
  expect(await boardRefusal(store, id, studioDestination())).toBe('deleted');
});

it('regression: an API that does not say the session was deleted makes the device give up nothing', async () => {
  const { id, store } = await noteOverDeletedSession(true);
  const waiting = await store.read((tx) => tx.pending());
  expect(waiting.filter((event) => event.clientEntityId === id)).toMatchObject([{ operation: 'create' }]);
});

it.each([['a name', { title: 'Plans' }, { title: 'Plans', mode: 'work', folder: 'Work' }], ['a folder', { folder: 'Later' }, { title: 'Budget', mode: 'work', folder: 'Later' }]])(
  'regression: %s given on one panel leaves what the other set', async (_case, patch, kept) => {
    const { server, id, first, second } = twoPanels();
    await work(first, id, null, { title: 'Budget' }, { mode: 'work' }, { folder: 'Work' });
    await push(first, server);
    // As if it had been made with all three, and nobody had changed it since: a row somebody changed is asked about.
    server.entity('canvas-board', id)!.version = 1;
    await work(second, id, null, patch);
    expect(await push(second, server)).toBe(0);
    expect(server.entity('canvas-board', id)!.payload).toMatchObject(kept);
  });

it('regression: a draft is made with what was first set on it, in one event', async () => {
  const { id, first } = twoPanels();
  await work(first, id, null, { title: 'Budget' });
  expect(await first.store.read((tx) => tx.pending())).toMatchObject([{ operation: 'create', payload: { title: 'Budget' } }]);
  const unnamed = crypto.randomUUID();
  await work(first, unnamed, null, { mode: 'work' });
  // The default name is on the wire, where an API that is already out asks for one, and nowhere on the device.
  expect((await first.store.read((tx) => tx.pending())).filter((event) => event.clientEntityId === unnamed))
    .toMatchObject([{ operation: 'create', payload: { title: UNNAMED_SESSION, mode: 'work' } }]);
  expect(await headerOn(first, unnamed)).toEqual({ mode: 'work' });
});

it('regression: a board the workspace has under the default name has no name here, so each surface shows its own default', async () => {
  const { server, id, first, second } = twoPanels();
  await work(first, id, uuid());
  await push(first, server);
  second.select();
  await readIn(second, id, server);
  expect((await headerOn(second, id)).title).toBeUndefined();
  expect(await listWorkspaceBoards()).toMatchObject([{ sessionId: id, title: '' }]);
});

it('regression: a board renamed to the default name keeps the one it had', async () => {
  const { id, first } = twoPanels();
  await work(first, id, null, { title: 'Budget' }, { title: UNNAMED_SESSION });
  expect(await headerOn(first, id)).toEqual({ title: 'Budget' });
});

it('regression: a name somebody has changed in the workspace since is not replaced by the other panel\'s', async () => {
  const server = createFakeBoardServer();
  const id = crypto.randomUUID(), other = uuid();
  const first = device('device-a'), second = device('device-b');
  await first.draft(id, [sticky(uuid(), 0)]);
  await second.draft(id, [sticky(other, 200)], 'Theirs');
  signIn();
  first.select();
  await claimPendingDrafts();
  await push(first, server);
  await updateLocalCreationSession(id, { title: 'Newer' });
  expect(await push(first, server)).toBe(0);
  second.select();
  await claimPendingDrafts();
  await push(second, server);
  expect(server.entity('canvas-board', id)).toMatchObject({ payload: { title: 'Newer' } });
  expect(server.snapshot(id).graph.objects.map((object) => object.id)).toContain(other);
});
