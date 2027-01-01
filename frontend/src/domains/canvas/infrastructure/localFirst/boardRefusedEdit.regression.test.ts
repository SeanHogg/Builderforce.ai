// @vitest-environment jsdom
/** An edit the server refused for good is offered to the person before the server's value takes its place. */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { reasonKeyOf } from '@/components/canvas/boardConflictView';
import { listBoardConflicts, resolveBoardConflict, REFUSED_REASON } from './boardConflicts';
import { commitBoardDiff, createBoard } from './boardCommit';
import { CANVAS_OBJECT, type ObjectPayload, type ServerBoardSnapshot } from './boardRecords';
import { ingestFromServer, readBoard } from './boardReplica';
import { ACCOUNT, boardOf, openTestStore, sticky, testContext, uuid } from './boardTestkit';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

/** A board the server holds with card "old", then edited to "mine" and refused. */
async function refusedEdit() {
  const db = openTestStore(indexedDB, `refused-edit-${uuid()}`, 'device-a');
  open.push(db);
  const ctx = testContext(db);
  const [boardId, x] = [uuid(), uuid()];
  await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'B' }, board: boardOf([sticky(x, 0, 'old')]) });
  const start = (await readBoard(db, boardId))!;
  const snapshot: ServerBoardSnapshot = { id: boardId, title: 'B', revision: 1, graph: start.graph, timeline: [], versions: { [boardId]: 1, [x]: 1 } };
  await db.transact(async (tx) => {
    const ids: string[] = [];
    await tx.scanPending((event) => { ids.push(event.eventId); });
    await tx.acknowledge(ids);
  });
  await ingestFromServer(db, snapshot, ACCOUNT);
  await commitBoardDiff(ctx, boardId, start.board, boardOf([sticky(x, 0, 'mine')]));
  await db.transact(async (tx) => {
    const ids: string[] = [];
    await tx.scanPending((event) => { ids.push(event.eventId); });
    for (const id of ids) await tx.deadLetter(id, 'forbidden', new Date().toISOString());
  });
  const titleOf = async () => ((await db.read((tx) => tx.get<ObjectPayload>(CANVAS_OBJECT, x)))!.payload.content as { title?: string }).title;
  return { db, ctx, boardId, snapshot, titleOf };
}

describe('a refused board edit', () => {
  it('regression: the server value read in does not silently replace a refused edit', async () => {
    const { db, boardId, snapshot, titleOf } = await refusedEdit();
    await ingestFromServer(db, snapshot, ACCOUNT, { replaceMissing: true });
    await ingestFromServer(db, snapshot, ACCOUNT, { replaceMissing: true });
    expect(await titleOf()).toBe('mine');
    const [offer, ...rest] = await listBoardConflicts(db, boardId);
    expect(rest).toEqual([]);
    expect(offer.reason).toBe(REFUSED_REASON);
    expect(reasonKeyOf(offer)).toBe('reasonRefused');
  });

  it('takes the server value once the person chooses it, and asks no more', async () => {
    const { db, ctx, boardId, snapshot, titleOf } = await refusedEdit();
    await ingestFromServer(db, snapshot, ACCOUNT);
    const [offer] = await listBoardConflicts(db, boardId);
    await resolveBoardConflict(ctx, offer.id, 'theirs');
    await ingestFromServer(db, snapshot, ACCOUNT);
    expect(await titleOf()).toBe('old');
    expect(await listBoardConflicts(db, boardId)).toEqual([]);
  });
});
