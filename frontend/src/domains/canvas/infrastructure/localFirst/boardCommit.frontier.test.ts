// @vitest-environment jsdom
/**
 * The board frontier rides NOTHING in the board's sync: not the header record, not the journal. It
 * has its own door (`PUT /:id/frontier`, `boardFrontierReport.ts`). So the header a device sends is
 * exactly title, mode and the rest it always was, and a stage move journals no board event — a device
 * behind on a rename can never send a stale header just because its stage moved.
 */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import type { JournalEvent } from '@builderforce/local-first';
import type { CanvasObject } from '../../domain/canvasObject';
import { commitBoardDiff, createBoard, updateBoardHeader } from './boardCommit';
import { readBoard } from './boardReplica';
import { CANVAS_BOARD } from './boardRecords';
import { ACCOUNT, boardOf, openTestStore, testContext, uuid } from './boardTestkit';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

// Together these read as the `run` stage.
const idea = (id: string) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'idea', title: 'Dog walking for towers', stage: 'captured' } }) as CanvasObject;
const app = (id: string) => ({ id, type: 'creation', position: { x: 200, y: 0 }, data: { kind: 'build', title: 'Local app', localAppKey: 'key-1', modality: 'designer' } }) as CanvasObject;

function fresh() {
  const store = openTestStore(indexedDB, `frontier-${uuid()}`);
  open.push(store);
  return { store, ctx: testContext(store) };
}

type Store = ReturnType<typeof fresh>['store'];
const boardEvents = async (store: Store, boardId: string): Promise<JournalEvent[]> =>
  (await store.read((tx) => tx.pending())).filter((event) => event.entityType === CANVAS_BOARD && event.clientEntityId === boardId);

describe('the board header sync carries no frontier', () => {
  it('regression: a board created with a running app sends a header with no frontier', async () => {
    const { store, ctx } = fresh();
    const boardId = uuid();
    await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Imported' }, board: boardOf([idea(uuid()), app(uuid())]) });
    expect((await readBoard(store, boardId))!.header.payload).not.toHaveProperty('frontier');
    const [create] = await boardEvents(store, boardId);
    expect(create!.payload).not.toHaveProperty('frontier');
  });

  it('regression: a stage move journals no board event, so a stale title on this device is never sent', async () => {
    const { store, ctx } = fresh();
    const boardId = uuid();
    await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Old title (another device renamed it)', mode: 'chat' } });
    const before = (await readBoard(store, boardId))!;
    const eventsBefore = (await boardEvents(store, boardId)).length;

    await commitBoardDiff(ctx, boardId, before.board, boardOf([idea(uuid()), app(uuid())]));

    expect(await boardEvents(store, boardId)).toHaveLength(eventsBefore);
    expect((await readBoard(store, boardId))!.header.version).toBe(before.header.version);
  });

  it('regression: a rename sends title and mode only, with its base version counting every queued header event', async () => {
    const { store, ctx } = fresh();
    const boardId = uuid();
    await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Dog walking' } });
    await updateBoardHeader(ctx, boardId, { title: 'Dog walking, renamed' });
    const rename = (await boardEvents(store, boardId)).at(-1)!;
    expect(rename.payload).toMatchObject({ title: 'Dog walking, renamed' });
    expect(rename.payload).not.toHaveProperty('frontier');
    expect(rename.baseVersion).toBe(1);
  });
});
