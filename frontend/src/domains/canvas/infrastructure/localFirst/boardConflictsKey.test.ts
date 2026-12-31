// @vitest-environment jsdom
/**
 * A server conflict is one row per OBJECT: however many of its edits are held, the person decides once
 * and the decision settles every held event of that object.
 */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { createPlatformPolicy } from '@builderforce/local-first';
import type { IndexedDbLocalFirstStore } from '@builderforce/local-first/indexed-db';
import { createWebSyncDriver } from '@/lib/localFirst/webSyncDriver';
import { createWebSyncLease } from '@/lib/localFirst/webSyncLease';
import type { CanvasBoard } from '../../domain/canvasBoard';
import { captureBoardConflicts, listBoardConflicts, resolveBoardConflict } from './boardConflicts';
import { commitBoardDiff, createBoard } from './boardCommit';
import { openBoard } from './boardOpen';
import { readBoard } from './boardReplica';
import { CANVAS_OBJECT } from './boardRecords';
import { isBoardChangeRefused } from './boardSyncOutcome';
import { createPullBoardSource } from './pullBoardSource';
import {
  ACCOUNT, AT, boardOf, createFakeBoardServer, openTestStore, sticky, testContext, uuid, type FakeBoardServer,
} from './boardTestkit';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

const retitle = (board: CanvasBoard, id: string, title: string): CanvasBoard =>
  boardOf(board.nodes.map((node) => (node.id === id ? { ...node, data: { ...node.data, title } } : node)), board.edges);

function syncOf(store: IndexedDbLocalFirstStore, server: FakeBoardServer, deviceId: string) {
  const driver = createWebSyncDriver({
    store, deviceId, destination: () => ACCOUNT,
    policy: createPlatformPolicy({ synchronize: true }),
    fetch: server.fetch, baseUrl: 'https://api.example', headers: { authorization: 'Bearer t' },
    lease: createWebSyncLease({ deviceId, locks: null }), events: new EventTarget(), debounceMs: 0, report: () => undefined,
  });
  open.push({ close: () => driver.stop() });
  return driver;
}

describe('server conflicts are keyed by object', () => {
  it('regression: three held edits of one object show ONE row, and resolving it clears them all', async () => {
    const server = createFakeBoardServer();
    const dbA = openTestStore(indexedDB, `key-a-${uuid()}`, 'device-a');
    const dbB = openTestStore(indexedDB, `key-b-${uuid()}`, 'device-b');
    open.push(dbA, dbB);
    const a = testContext(dbA, 'device-a');
    const b = testContext(dbB, 'device-b');
    const [boardId, x] = [uuid(), uuid()];
    await createBoard(a, { boardId, destination: ACCOUNT, header: { title: 'Keyed' }, board: boardOf([sticky(x, 0, 'X')]) });
    const syncA = syncOf(dbA, server, 'device-a');
    const syncB = syncOf(dbB, server, 'device-b');
    await syncA.syncNow();
    const source = createPullBoardSource({ transport: server.transport, destination: ACCOUNT });
    await (await openBoard({ store: dbB, destination: ACCOUNT, source, report: () => undefined }, boardId)).reconciled;

    const atA = (await readBoard(dbA, boardId))!;
    const atB = (await readBoard(dbB, boardId))!;
    await commitBoardDiff(a, boardId, atA.board, retitle(atA.board, x, 'from A'));
    await syncA.syncNow();
    // Device B edits the same object three times before it syncs: three journal events for one object.
    let current = atB.board;
    for (const title of ['B1', 'B2', 'B3']) {
      const next = retitle(current, x, title);
      await commitBoardDiff(b, boardId, current, next);
      current = next;
    }
    await syncB.syncNow();

    await captureBoardConflicts(dbB, server.snapshot(boardId));
    await captureBoardConflicts(dbB, server.snapshot(boardId));
    const rows = await listBoardConflicts(dbB, boardId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toBe(`canvas:canvas-object:${x}`);

    await resolveBoardConflict(b, rows[0]!.id, 'theirs');
    expect(await listBoardConflicts(dbB, boardId)).toEqual([]);
    expect((await syncB.syncNow()).pending).toBe(0);
  });

  it('regression: keeping an edit as a copy ends an earlier refusal of the object the server deleted', async () => {
    const store = openTestStore(indexedDB, `key-copy-${uuid()}`);
    open.push(store);
    const ctx = testContext(store);
    const [boardId, x] = [uuid(), uuid()];
    await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Copied' }, board: boardOf([sticky(x, 0, 'X')]) });
    await store.transact(async (tx) => {
      for (const event of await tx.pending()) {
        await tx.putMapping({ destination: ACCOUNT, entityType: event.entityType, clientEntityId: event.clientEntityId, serverId: event.clientEntityId, serverVersion: 1 });
        await tx.acknowledge([event.eventId]);
      }
    });
    const saved = (await readBoard(store, boardId))!.board;
    await commitBoardDiff(ctx, boardId, saved, retitle(saved, x, 'edited'));
    await store.transact(async (tx) => {
      for (const event of await tx.pending()) if (event.clientEntityId === x) await tx.deadLetter(event.eventId, 'canvas_object_invalid', AT);
      const local = (await tx.get(CANVAS_OBJECT, x))!;
      await tx.putConflict({
        id: 'deleted-there', clientEntityId: x, entityType: CANVAS_OBJECT, local,
        remote: { ...local, version: 2, deletedAt: AT }, reason: 'edit_vs_remote_delete', createdAt: AT,
      });
    });
    expect(await isBoardChangeRefused(store, boardId, ACCOUNT)).toBe(true);

    await resolveBoardConflict(ctx, 'deleted-there', 'restore-copy');
    expect(await isBoardChangeRefused(store, boardId, ACCOUNT)).toBe(false);
    expect((await readBoard(store, boardId))!.board.nodes.map((node) => node.data.title)).toEqual(['edited']);
  });
});
