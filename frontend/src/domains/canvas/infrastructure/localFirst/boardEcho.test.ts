// @vitest-environment jsdom
/**
 * One tab, no collaborators: the tab's OWN pushes come back (the room's `canvas.changed` -> a server
 * read-in) and the Brain's live-turn mirror rewrites its hub object on every tool call. Neither is
 * another writer, so neither may become a conflict, lower what the server is known to hold, or take
 * back a row the server just accepted.
 */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { mergedMessagesOf } from '@builderforce/creation-canvas-contract';
import { createPlatformPolicy } from '@builderforce/local-first';
import type { IndexedDbLocalFirstStore } from '@builderforce/local-first/indexed-db';
import { createWebSyncDriver } from '@/lib/localFirst/webSyncDriver';
import { createWebSyncLease } from '@/lib/localFirst/webSyncLease';
import type { CanvasBoard } from '../../domain/canvasBoard';
import type { CanvasObject } from '../../domain/canvasObject';
import { listBoardConflicts } from './boardConflicts';
import { createBoard } from './boardCommit';
import { reconcileBoard } from './boardOpen';
import { CANVAS_OBJECT } from './boardRecords';
import { ingestFromServer, mappedKeysOf, readBoard } from './boardReplica';
import { openBoardSession } from './boardSession';
import { localProvenance, pageTabId, withWriter, writerIdOf, writtenByTab } from './boardWriter';
import {
  ACCOUNT, boardOf, createFakeBoardServer, openTestStore, sticky, testContext, uuid, type FakeBoardServer,
} from './boardTestkit';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

const retitle = (board: CanvasBoard, id: string, title: string): CanvasBoard =>
  boardOf(board.nodes.map((node) => (node.id === id ? { ...node, data: { ...node.data, title } } : node)), board.edges);
const titleOf = (board: CanvasBoard, id: string): unknown => board.nodes.find((node) => node.id === id)?.data.title;
const brainNode = (id: string): CanvasObject => ({ id, type: 'creation', position: { x: 400, y: 0 }, data: { kind: 'chat', title: 'Brain' } });
const withMirror = (board: CanvasBoard, brainId: string, mirror: Record<string, unknown>): CanvasBoard =>
  boardOf(board.nodes.map((node) => (node.id === brainId ? { ...node, data: { ...node.data, ...mirror } as CanvasObject['data'] } : node)), board.edges);

function syncOf(store: IndexedDbLocalFirstStore, server: FakeBoardServer) {
  const driver = createWebSyncDriver({
    store, deviceId: 'device-a', destination: () => ACCOUNT,
    policy: createPlatformPolicy({ synchronize: true }),
    fetch: server.fetch, baseUrl: 'https://api.example', headers: { authorization: 'Bearer t' },
    lease: createWebSyncLease({ deviceId: 'device-a', locks: null }), events: new EventTarget(), debounceMs: 0, report: () => undefined,
  });
  open.push({ close: () => driver.stop() });
  return driver;
}

/** One tab over one device, its board (a card and the Brain hub) created and accepted by the server. */
async function oneTab() {
  const server = createFakeBoardServer();
  const db = openTestStore(indexedDB, `echo-${uuid()}`, 'device-a');
  open.push(db);
  const ctx = testContext(db);
  const [boardId, x, brainId] = [uuid(), uuid(), uuid()];
  await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Echo' }, board: boardOf([sticky(x, 0, 'X'), brainNode(brainId)]) });
  const sync = syncOf(db, server);
  await sync.syncNow();
  const start = (await readBoard(db, boardId))!;
  const session = openBoardSession(ctx, start);
  const serverVersion = async (id: string) => (await db.read((tx) => tx.mapping(CANVAS_OBJECT, id, ACCOUNT)))?.serverVersion;
  return { server, db, ctx, boardId, x, brainId, sync, start, session, serverVersion };
}

describe('a tab\'s own pushes echoed back from the server', () => {
  it('regression: a stale read-in neither overwrites the newer local value nor lowers the server version, and the next edit is no conflict', async () => {
    const { server, db, boardId, x, sync, start, session, serverVersion } = await oneTab();
    await session.commit({ board: retitle(start.board, x, 'e1'), timeline: [] });
    await sync.syncNow();
    // The room announces e1's revision; the snapshot it leads to is read...
    const echoed = server.snapshot(boardId);
    // ...but the Brain's next tool call lands and is accepted before that read-in runs.
    await session.commit({ board: retitle(start.board, x, 'e2'), timeline: [] });
    await sync.syncNow();
    expect(await serverVersion(x)).toBe(3);
    const before = (await readBoard(db, boardId))!;

    const outcome = await reconcileBoard(
      { store: db, destination: ACCOUNT, source: { read: async () => echoed }, exclusive: session.exclusive, report: () => undefined },
      boardId, before,
    );
    expect(['current', 'replaced']).toContain(outcome.kind);

    const after = (await readBoard(db, boardId))!;
    expect(titleOf(after.board, x)).toBe('e2');
    expect(after.versions[x]).toBe(before.versions[x]);
    expect(await serverVersion(x)).toBe(3);

    // The tab keeps editing from what it held: no conflict, and the server accepts it as the next version.
    const committed = await session.commit({ board: retitle(start.board, x, 'e3'), timeline: [] });
    expect(committed.conflicts).toEqual([]);
    expect(committed.written).toBe(1);
    expect(await listBoardConflicts(db, boardId)).toEqual([]);
    const round = await sync.syncNow();
    expect(round.lastSummary?.conflicts ?? 0).toBe(0);
    expect(server.entity('canvas-object', x)!.version).toBe(4);
  });

  it('regression: a collaborator edit plus a local edit of the same object gives one conflict, never a silent overwrite', async () => {
    const { server, db, boardId, x, start, session } = await oneTab();
    server.collaboratorEdit(boardId, x, { title: 'from the collaborator' });
    const before = (await readBoard(db, boardId))!;
    await reconcileBoard(
      { store: db, destination: ACCOUNT, source: { read: async () => server.snapshot(boardId) }, exclusive: session.exclusive, report: () => undefined },
      boardId, before,
    );
    const stored = (await readBoard(db, boardId))!;
    expect(titleOf(stored.board, x)).toBe('from the collaborator');
    expect(stored.versions[x]).toBeGreaterThan(before.versions[x]!);

    // The screen was not idle, so it still shows the old X; the person's autosave then commits their own edit of it.
    const committed = await session.commit({ board: retitle(start.board, x, 'mine'), timeline: [] });
    expect(committed.conflicts).toEqual([x]);
    expect(committed.written).toBe(0);
    expect(titleOf((await readBoard(db, boardId))!.board, x)).toBe('from the collaborator');
    const conflicts = await listBoardConflicts(db, boardId);
    expect(conflicts).toHaveLength(1);
    expect((conflicts[0]!.local.payload as { content: { title: string } }).content.title).toBe('mine');
    expect((conflicts[0]!.remote.payload as { content: { title: string } }).content.title).toBe('from the collaborator');
  });

  it('regression: a server read-in that bumps a row without changing what the tab last committed is rebased silently', async () => {
    const { db, boardId, x, start, session, sync } = await oneTab();
    // The tab's own echo: e1 committed and pushed, then read back in (server provenance) with the SAME content.
    await session.commit({ board: retitle(start.board, x, 'e1'), timeline: [] });
    await sync.syncNow();
    // The stored row is moved by a read-in whose payload is exactly what the session committed.
    await db.transact(async (tx) => {
      const row = (await tx.get(CANVAS_OBJECT, x))!;
      await tx.put({ ...row, version: row.version + 1, baseVersion: row.version, provenance: { deviceId: 'server', source: 'imported', evidence: 'server-observed' } }, row.version);
    });
    const committed = await session.commit({ board: retitle(start.board, x, 'e2'), timeline: [] });
    expect(committed.conflicts).toEqual([]);
    expect(await listBoardConflicts(db, boardId)).toEqual([]);
  });

  it('regression: an equal version with a different payload and no pending event is ingested (the mapping is not ahead)', async () => {
    const { server, db, boardId, x } = await oneTab();
    server.collaboratorEdit(boardId, x, { title: 'diverged' });
    const snapshot = server.snapshot(boardId);
    // A conflict/refusal receipt carried the server's version into the mapping without the payload.
    await db.transact((tx) => tx.putMapping({ destination: ACCOUNT, entityType: CANVAS_OBJECT, clientEntityId: x, serverId: x, serverVersion: snapshot.versions![x]! }));
    await ingestFromServer(db, snapshot, ACCOUNT, { replaceMissing: true });
    expect(titleOf((await readBoard(db, boardId))!.board, x)).toBe('diverged');
  });
});

describe('ingesting a server snapshot', () => {
  it('regression: never lowers serverVersion and never tombstones a create the server accepted after the snapshot was read', async () => {
    const { server, db, ctx, boardId, x, sync, start, session, serverVersion } = await oneTab();
    const mappedBefore = await mappedKeysOf(db, boardId, ACCOUNT);
    const stale = server.snapshot(boardId);
    expect(stale.versions?.[x]).toBe(1);

    const created = uuid();
    await session.commit({ board: boardOf([...retitle(start.board, x, 'edited').nodes, sticky(created, 200, 'new')], start.board.edges), timeline: [] });
    await sync.syncNow();
    expect(await serverVersion(x)).toBe(2);
    expect(await serverVersion(created)).toBe(1);

    const result = await ingestFromServer(db, stale, ACCOUNT, { replaceMissing: true, mappedBefore });
    expect(result.removed).toBe(0);
    const board = (await readBoard(db, boardId))!.board;
    expect(board.nodes.map((node) => node.id)).toContain(created);
    expect(titleOf(board, x)).toBe('edited');
    expect(await serverVersion(x)).toBe(2);
    expect(withWriter(ctx).tabId).toBeDefined();
  });

  it('still tombstones a row the server held and no longer lists', async () => {
    const { server, db, boardId, x } = await oneTab();
    const mappedBefore = await mappedKeysOf(db, boardId, ACCOUNT);
    server.collaboratorDeleteObject(boardId, x);
    const result = await ingestFromServer(db, server.snapshot(boardId), ACCOUNT, { replaceMissing: true, mappedBefore });
    expect(result.removed).toBe(1);
    expect((await readBoard(db, boardId))!.board.nodes.map((node) => node.id)).not.toContain(x);
  });

  it('regression: the messages of an undone merge leave this device and are not written again; any other message stays', async () => {
    const { server, db, boardId, start, session } = await oneTab();
    const said = (clientMessageId: string) => ({ clientMessageId, role: 'user' as const, body: clientMessageId, createdAt: '2026-11-24T11:00:00.000Z' });
    const copy = said(`${mergedMessagesOf('m1')}0`), own = said('own');
    const held = async () => (await readBoard(db, boardId))!.timeline.map((message) => message.clientMessageId).sort();
    // On screen before the read-in has brought it: this device does not write it.
    await session.commit({ board: start.board, timeline: [copy] });
    expect(await held()).toEqual([]);
    const board = server.snapshot(boardId);
    await ingestFromServer(db, { ...board, timeline: [copy, own] }, ACCOUNT, { replaceMissing: true });
    expect(await held()).toEqual([copy.clientMessageId, 'own']);
    const mappedBefore = await mappedKeysOf(db, boardId, ACCOUNT);
    expect(await ingestFromServer(db, { ...board, timeline: [] }, ACCOUNT, { replaceMissing: true, mappedBefore })).toMatchObject({ removed: 1 });
    await session.commit({ board: start.board, timeline: [copy, own] });
    expect(await held()).toEqual(['own']);
  });
});

describe('the Brain hub object\'s live-turn mirror', () => {
  it('regression: churn during a run writes nothing, journals nothing and produces zero conflicts, in either tab', async () => {
    const name = `brain-${uuid()}`;
    const tabA = openTestStore(indexedDB, name, 'device-a');
    const tabB = openTestStore(indexedDB, name, 'device-a');
    open.push(tabA, tabB);
    const [boardId, x, brainId] = [uuid(), uuid(), uuid()];
    await createBoard(testContext(tabA), { boardId, destination: ACCOUNT, header: { title: 'Run' }, board: boardOf([sticky(x, 0, 'X'), brainNode(brainId)]) });
    const startA = (await readBoard(tabA, boardId))!;
    const startB = (await readBoard(tabB, boardId))!;
    const sessionA = openBoardSession(testContext(tabA), startA);
    const sessionB = openBoardSession(testContext(tabB), startB);

    const mirrorAt = (call: number, running: boolean) => ({ messages: [{ role: 'user', content: 'go', createdAt: 't' }], trace: Array.from({ length: call }, (_, index) => ({ index })), brainRunning: running, brainRunStartedAt: 1, aiResponse: `step ${call}` });
    // The run: thirteen tool calls while running are not edits by anybody.
    for (let call = 1; call <= 13; call += 1) {
      const a = await sessionA.commit({ board: withMirror(startA.board, brainId, mirrorAt(call, true)), timeline: [] });
      const b = await sessionB.commit({ board: withMirror(startB.board, brainId, mirrorAt(call, true)), timeline: [] });
      expect([a.written, a.conflicts.length, b.written, b.conflicts.length]).toEqual([0, 0, 0, 0]);
    }
    const duringRun = (await readBoard(tabA, boardId))!.board.nodes.find((node) => node.id === brainId)!;
    expect(duringRun.data).not.toHaveProperty('trace');
    expect(duringRun.data).not.toHaveProperty('brainRunning');

    // The settled turn is ONE write (the authored transcript, trace and answer), and the other tab's identical write is no conflict.
    const settled = await sessionA.commit({ board: withMirror(startA.board, brainId, mirrorAt(14, false)), timeline: [] });
    expect([settled.written, settled.conflicts.length]).toEqual([1, 0]);
    const other = await sessionB.commit({ board: withMirror(startB.board, brainId, mirrorAt(14, false)), timeline: [] });
    expect(other.conflicts).toEqual([]);
    expect(await listBoardConflicts(tabA, boardId)).toEqual([]);
    const stored = (await readBoard(tabA, boardId))!.board.nodes.find((node) => node.id === brainId)!;
    // The trace is per-tab run state: never stored, never synced.
    expect(stored.data).not.toHaveProperty('trace');
    expect(stored.data).toHaveProperty('aiResponse', 'step 14');
    expect(stored.data).not.toHaveProperty('brainRunning');

    // A mirror re-render with UNCHANGED values writes nothing at all.
    const again = await sessionA.commit({ board: withMirror(startA.board, brainId, mirrorAt(14, false)), timeline: [] });
    expect([again.written, again.conflicts.length]).toEqual([0, 0]);

    // A real edit alongside a running turn is still written, and only that.
    const real = await sessionA.commit({ board: withMirror(retitle(startA.board, x, 'real'), brainId, mirrorAt(15, true)), timeline: [] });
    expect(real.written).toBe(1);
  });
});

describe('two tabs', () => {
  it('regression: a genuine second-tab edit is exactly ONE conflict per object, however often the other tab bumps it', async () => {
    const name = `tabs-${uuid()}`;
    const tabA = openTestStore(indexedDB, name, 'device-a');
    const tabB = openTestStore(indexedDB, name, 'device-a');
    open.push(tabA, tabB);
    const [boardId, x] = [uuid(), uuid()];
    await createBoard(testContext(tabA), { boardId, destination: ACCOUNT, header: { title: 'Tabs' }, board: boardOf([sticky(x, 0, 'X')]) });
    const startA = (await readBoard(tabA, boardId))!;
    const startB = (await readBoard(tabB, boardId))!;
    const sessionA = openBoardSession(testContext(tabA), startA);
    const sessionB = openBoardSession(testContext(tabB), startB);

    await sessionA.commit({ board: retitle(startA.board, x, 'A1'), timeline: [] });
    expect((await sessionB.commit({ board: retitle(startB.board, x, 'B1'), timeline: [] })).conflicts).toEqual([x]);
    await sessionA.commit({ board: retitle(startA.board, x, 'A2'), timeline: [] });
    expect((await sessionB.commit({ board: retitle(startB.board, x, 'B2'), timeline: [] })).conflicts).toEqual([x]);

    const conflicts = await listBoardConflicts(tabB, boardId);
    expect(conflicts).toHaveLength(1);
    expect((conflicts[0]!.local.payload as { content: { title: string } }).content.title).toBe('B2');
    expect((conflicts[0]!.remote.payload as { content: { title: string } }).content.title).toBe('A2');
  });

  it('gives each open store its own writer id, stable for its life', () => {
    const a = openTestStore(indexedDB, `w-${uuid()}`, 'device-a');
    const b = openTestStore(indexedDB, `w-${uuid()}`, 'device-a');
    open.push(a, b);
    expect(writerIdOf(a)).toBe(writerIdOf(a));
    expect(writerIdOf(a)).not.toBe(writerIdOf(b));
  });
});

describe('boardWriter', () => {
  it('stamps the tab on a local write and recognises this tab\'s own writes only', () => {
    const mine = localProvenance({ deviceId: 'd', tabId: 't1' });
    expect(mine).toEqual({ deviceId: 'd', source: 'local', tabId: 't1' });
    expect(localProvenance({ deviceId: 'd' })).toEqual({ deviceId: 'd', source: 'local' });
    expect(writtenByTab({ provenance: mine }, 't1')).toBe(true);
    expect(writtenByTab({ provenance: mine }, 't2')).toBe(false);
    expect(writtenByTab({ provenance: { deviceId: 'server', source: 'imported' } }, 't1')).toBe(false);
    expect(writtenByTab({ provenance: { deviceId: 'd', source: 'local' } }, 't1')).toBe(false);
    expect(writtenByTab({}, 't1')).toBe(false);
    expect(writtenByTab({ provenance: mine }, undefined)).toBe(false);
  });

  it('regression: the writer id is per page load, so a runtime re-created in one tab keeps its identity', () => {
    expect(pageTabId()).toBe(pageTabId());
    const a = openTestStore(indexedDB, `p-${uuid()}`, 'device-a');
    const b = openTestStore(indexedDB, `p-${uuid()}`, 'device-a');
    open.push(a, b);
    // The Studio runtime names the page id explicitly: two store handles in one tab are the same writer.
    expect(withWriter({ store: a, tabId: pageTabId() }).tabId).toBe(withWriter({ store: b, tabId: pageTabId() }).tabId);
  });

  it('withWriter keeps an explicit tab id and adds none to a context without a store', () => {
    expect(withWriter({ tabId: 'x', store: {} }).tabId).toBe('x');
    expect(withWriter({}).tabId).toBeUndefined();
  });
});
