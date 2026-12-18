// @vitest-environment jsdom
/**
 * One person, one tab, nobody else on the board — and the Canvas kept saying "1 edit needs your decision".
 *
 *   - The server stores a push in its canonical form (nulls filled in), so the tab's OWN push read back looked like a newer,
 *     server-authored version of the object.
 *   - The board record's server version moved on every object write (its revision), so the tab's next rename / mode switch
 *     was refused as behind and held — a "conflict" whose server side was the tab's own title.
 *
 * An own echo is never a conflict, a settled question is not asked again, and two writers changing the same field still are.
 */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { createPlatformPolicy } from '@builderforce/local-first';
import type { IndexedDbLocalFirstStore } from '@builderforce/local-first/indexed-db';
import { createWebSyncDriver } from '@/lib/localFirst/webSyncDriver';
import { createWebSyncLease } from '@/lib/localFirst/webSyncLease';
import type { CanvasBoard } from '../../domain/canvasBoard';
import { captureBoardConflicts, listBoardConflicts, resolveBoardConflict } from './boardConflicts';
import { commitBoardDiff, createBoard, updateBoardHeader } from './boardCommit';
import { CANVAS_BOARD, CANVAS_OBJECT, type BoardPayload } from './boardRecords';
import { ingestFromServer, readBoard } from './boardReplica';
import { openBoardSession } from './boardSession';
import { sameServerValue, withServerBoardFields } from './boardServerForm';
import { ACCOUNT, boardOf, createFakeBoardServer, openTestStore, sticky, testContext, uuid, type FakeBoardServer } from './boardTestkit';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

const retitle = (board: CanvasBoard, id: string, title: string): CanvasBoard =>
  boardOf(board.nodes.map((node) => (node.id === id ? { ...node, data: { ...node.data, title } } : node)), board.edges);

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

/** One tab over one device: a board (one card) created and accepted by the server. */
async function oneTab() {
  const server = createFakeBoardServer();
  const db = openTestStore(indexedDB, `own-echo-${uuid()}`, 'device-a');
  open.push(db);
  const ctx = testContext(db);
  const [boardId, x] = [uuid(), uuid()];
  await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'builderforce.ai' }, board: boardOf([sticky(x, 0, 'X')]) });
  const sync = syncOf(db, server);
  await sync.syncNow();
  return { server, db, ctx, boardId, x, sync };
}

/** The server moves the board record's version without changing what a header edit can change (its revision moved). */
function bumpBoardVersion(server: FakeBoardServer, boardId: string, title?: string): void {
  const board = server.entity(CANVAS_BOARD, boardId)!;
  board.version += 1;
  if (title !== undefined) board.payload = { ...(board.payload as BoardPayload), title };
}

describe('sameServerValue', () => {
  it('reads an object the server filled its nulls into, and a board by its title and mode, as the same value', () => {
    expect(sameServerValue(CANVAS_OBJECT, { kind: 'sticky', content: { title: 'X' } }, { kind: 'sticky', content: { title: 'X' }, resourceType: null, resourceId: null, resourceRevision: null })).toBe(true);
    expect(sameServerValue(CANVAS_OBJECT, { kind: 'sticky', content: { title: 'X' } }, { kind: 'sticky', content: { title: 'Y' }, resourceRevision: null })).toBe(false);
    expect(sameServerValue(CANVAS_BOARD, { title: 'T', folder: 'Q4' }, { title: 'T', mode: 'chat' })).toBe(true);
    expect(sameServerValue(CANVAS_BOARD, { title: 'T', mode: 'work' }, { title: 'T', mode: 'chat' })).toBe(false);
  });
});

describe('an own write echoed back is never a conflict', () => {
  it('regression: the server\'s canonical copy of the tab\'s push is not taken in as a newer version, and the next edit is no conflict', async () => {
    const { server, db, ctx, boardId, x, sync } = await oneTab();
    const start = (await readBoard(db, boardId))!;
    const session = openBoardSession(ctx, start);
    await session.commit({ board: retitle(start.board, x, 'e1'), timeline: [] });
    await sync.syncNow();
    const before = (await db.read((tx) => tx.get(CANVAS_OBJECT, x)))!;

    // The server hands the pushed card back in its own form: the resource fields it stores as null are filled in.
    const snapshot = server.snapshot(boardId);
    snapshot.graph.objects = snapshot.graph.objects.map((object) => ({ ...object, resourceType: null, resourceId: null, resourceRevision: null }));
    await ingestFromServer(db, snapshot, ACCOUNT, { replaceMissing: true });

    const after = (await db.read((tx) => tx.get(CANVAS_OBJECT, x)))!;
    expect(after.version).toBe(before.version);
    expect(after.provenance?.source).toBe('local');
    const committed = await session.commit({ board: retitle(start.board, x, 'e2'), timeline: [] });
    expect(committed.conflicts).toEqual([]);
    expect(committed.written).toBe(1);
    expect(await listBoardConflicts(db, boardId)).toEqual([]);
  });

  it('regression: a held rename the server already holds (it reached the server another way) is settled, not asked', async () => {
    const { server, db, ctx, boardId, sync } = await oneTab();
    // The same rename reached the server first (its version moved); the device's own journaled rename is then behind.
    bumpBoardVersion(server, boardId, 'Renamed');
    await updateBoardHeader(ctx, boardId, { title: 'Renamed' });
    await sync.syncNow();

    expect(await captureBoardConflicts(db, server.snapshot(boardId))).toBe(0);
    expect(await listBoardConflicts(db, boardId)).toEqual([]);
    expect((await sync.syncNow()).pending).toBe(0);
  });
});

describe('a held delete is never an own echo', () => {
  it('regression: a delete held against an unchanged server value is asked, not acknowledged away', async () => {
    const { server, db, ctx, boardId, x, sync } = await oneTab();
    const start = (await readBoard(db, boardId))!;
    const session = openBoardSession(ctx, start);
    // The card's server version moved without its value changing, so this device's delete of it is behind and held.
    server.entity(CANVAS_OBJECT, x)!.version += 1;
    await session.commit({ board: boardOf([], start.board.edges), timeline: [] });
    await sync.syncNow();

    // The tombstone keeps its last payload, which equals the server's: that must not read as "the server holds my value".
    expect(await captureBoardConflicts(db, server.snapshot(boardId))).toBe(1);
    expect(server.entity(CANVAS_OBJECT, x)!.deleted).toBe(false);
  });
});

describe('a settled conflict stays settled', () => {
  it('regression: after "Keep mine", the re-sent rename meeting the same server title again is not asked twice', async () => {
    const { server, db, ctx, boardId, sync } = await oneTab();
    bumpBoardVersion(server, boardId, 'Theirs');
    await updateBoardHeader(ctx, boardId, { title: 'Mine' });
    await sync.syncNow();
    expect(await captureBoardConflicts(db, server.snapshot(boardId))).toBe(1);
    const [conflict] = await listBoardConflicts(db, boardId);
    await resolveBoardConflict(ctx, conflict!.id, 'mine');

    // The server's version moves again before the re-sent rename lands; its title is still the one already decided against.
    bumpBoardVersion(server, boardId);
    await sync.syncNow();
    expect(await captureBoardConflicts(db, server.snapshot(boardId))).toBe(0);
    expect(await listBoardConflicts(db, boardId)).toEqual([]);

    // The decision is applied again: the rename goes through on the next round.
    await sync.syncNow();
    expect((server.entity(CANVAS_BOARD, boardId)!.payload as BoardPayload).title).toBe('Mine');
  });

  it('regression: a mode another writer switched since "Keep mine" is a NEW question, not the settled one', async () => {
    const { server, db, ctx, boardId, sync } = await oneTab();
    bumpBoardVersion(server, boardId, 'Theirs');
    await updateBoardHeader(ctx, boardId, { title: 'Mine' });
    await sync.syncNow();
    expect(await captureBoardConflicts(db, server.snapshot(boardId))).toBe(1);
    const [conflict] = await listBoardConflicts(db, boardId);
    await resolveBoardConflict(ctx, conflict!.id, 'mine');

    // Same server title as the settled pair, but a collaborator switched the board's mode meanwhile.
    bumpBoardVersion(server, boardId);
    await sync.syncNow();
    const snapshot = { ...server.snapshot(boardId), mode: 'work' as const };
    expect(await captureBoardConflicts(db, snapshot)).toBe(1);
    const [asked] = await listBoardConflicts(db, boardId);
    expect((asked!.remote.payload as { mode?: string }).mode).toBe('work');
  });
});

describe('"Keep theirs" on a board takes the server\'s fields only', () => {
  it('withServerBoardFields: the server\'s title and mode over this device\'s header, every other field kept', () => {
    const local: BoardPayload = { title: 'Mine', mode: 'chat', folder: 'Q4', viewport: { x: 1, y: 2, zoom: 1.5 }, role: 'owner', serverRevision: 7 };
    expect(withServerBoardFields(local, { title: 'Theirs', mode: 'work' })).toEqual({ ...local, title: 'Theirs', mode: 'work' });
    // A server field the server's value does not carry stays as this device has it.
    expect(withServerBoardFields(local, { title: 'Theirs' })).toEqual({ ...local, title: 'Theirs' });
  });

  it('regression: settling a rename conflict with "Keep theirs" keeps this device\'s viewport and role', async () => {
    const { server, db, ctx, boardId, sync } = await oneTab();
    bumpBoardVersion(server, boardId, 'Theirs');
    await updateBoardHeader(ctx, boardId, { title: 'Mine' });
    await sync.syncNow();
    // This device's own header fields (never sent): where it was looking, and the role the server last gave it.
    const viewport = { x: 120, y: -40, zoom: 1.25 };
    await updateBoardHeader(ctx, boardId, { viewport, role: 'owner' });
    expect(await captureBoardConflicts(db, { ...server.snapshot(boardId), mode: 'work' as const })).toBe(1);
    const [conflict] = await listBoardConflicts(db, boardId);

    await resolveBoardConflict(ctx, conflict!.id, 'theirs');

    const header = (await db.read((tx) => tx.get<BoardPayload>(CANVAS_BOARD, boardId)))!;
    expect(header.payload).toMatchObject({ title: 'Theirs', mode: 'work', viewport, role: 'owner' });
    expect(await listBoardConflicts(db, boardId)).toEqual([]);
  });
});

describe('a later write accepted past a held one is not an own echo', () => {
  it('regression: the server holds this device\'s value only because its later edit overwrote another writer\'s — still asked', async () => {
    const { server, db, ctx, boardId, x, sync } = await oneTab();
    // Another writer retitles the card first: the card's server version moves past the one this device knows.
    server.collaboratorEdit(boardId, x, { title: 'From a collaborator' });
    let current = (await readBoard(db, boardId))!.board;
    for (const title of ['e1', 'e2']) {
      const next = retitle(current, x, title);
      await commitBoardDiff(ctx, boardId, current, next);
      current = next;
    }
    await sync.syncNow();

    // e1 is held behind the collaborator's version; e2's base names that version, so the server took it over theirs.
    const local = (await db.read((tx) => tx.get(CANVAS_OBJECT, x)))!;
    expect(sameServerValue(CANVAS_OBJECT, local.payload, server.entity(CANVAS_OBJECT, x)!.payload)).toBe(true);
    // The server's value equals this device's, but the held write was never sent past it: a conflict, not an own echo.
    expect(await captureBoardConflicts(db, server.snapshot(boardId))).toBe(1);
    const rows = await listBoardConflicts(db, boardId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(`canvas:${CANVAS_OBJECT}:${x}`);
  });
});

describe('two writers of the same field', () => {
  it('regression: another writer\'s different title against this device\'s rename is still ONE conflict', async () => {
    const { server, db, ctx, boardId, sync } = await oneTab();
    bumpBoardVersion(server, boardId, 'From a collaborator');
    await updateBoardHeader(ctx, boardId, { title: 'Mine' });
    await sync.syncNow();

    expect(await captureBoardConflicts(db, server.snapshot(boardId))).toBe(1);
    const conflicts = await listBoardConflicts(db, boardId);
    expect(conflicts).toHaveLength(1);
    expect((conflicts[0]!.remote.payload as { title: string }).title).toBe('From a collaborator');
    expect((conflicts[0]!.local.payload as BoardPayload).title).toBe('Mine');
  });
});
