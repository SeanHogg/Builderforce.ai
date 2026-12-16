// @vitest-environment jsdom
/**
 * `readBoardObjects` reads many boards in ONE read: one board that fails must never take the others
 * down, and `boardsTouchedBy` names exactly the boards a store change makes stale.
 */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import type { LocalFirstChange, LocalFirstStore, LocalFirstTransaction } from '@builderforce/local-first';
import { createBoard } from './boardCommit';
import { boardsTouchedBy, readBoardObjects } from './boardObjectsRead';
import { CANVAS_BOARD, CANVAS_OBJECT } from './boardRecords';
import { ACCOUNT, boardOf, openTestStore, sticky, testContext, uuid } from './boardTestkit';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

/** The real IndexedDB store, with every request for `broken`'s header failing inside the one read. */
function failingFor(store: LocalFirstStore, broken: string): LocalFirstStore {
  return {
    ...store,
    read: (work) => store.read((tx) => work(new Proxy(tx, {
      get(target, property, receiver) {
        if (property !== 'get') return Reflect.get(target, property, receiver) as unknown;
        return (entityType: string, id: string) => (id === broken
          ? Promise.reject(new Error('record unreadable'))
          : target.get(entityType as Parameters<LocalFirstTransaction['get']>[0], id));
      },
    }))),
  };
}

describe('readBoardObjects', () => {
  it('regression: one board whose read fails is listed in failed, and every other board in the same read still answers', async () => {
    const store = openTestStore(indexedDB, `objects-${uuid()}`);
    open.push(store);
    const ctx = testContext(store);
    const [first, broken, last] = [uuid(), uuid(), uuid()];
    const notes = { first: sticky(uuid(), 0, 'First'), broken: sticky(uuid(), 0, 'Broken'), last: sticky(uuid(), 0, 'Last') };
    await createBoard(ctx, { boardId: first, destination: ACCOUNT, header: { title: 'First' }, board: boardOf([notes.first]) });
    await createBoard(ctx, { boardId: broken, destination: ACCOUNT, header: { title: 'Broken' }, board: boardOf([notes.broken]) });
    await createBoard(ctx, { boardId: last, destination: ACCOUNT, header: { title: 'Last' }, board: boardOf([notes.last]) });

    const read = await readBoardObjects(failingFor(store, broken), [first, broken, last, uuid()]);

    expect(read.failed.map((failure) => failure.boardId)).toEqual([broken]);
    expect(read.nodes.get(first)?.map((node) => node.id)).toEqual([notes.first.id]);
    expect(read.nodes.get(last)?.map((node) => node.id)).toEqual([notes.last.id]);
    expect(read.nodes.has(broken)).toBe(false);
    expect(read.nodes.size).toBe(2);
  });
});

describe('boardsTouchedBy', () => {
  const change = (records: Record<string, string[]>): LocalFirstChange => ({
    records: new Map(Object.entries(records).map(([type, ids]) => [type, new Set(ids)])) as LocalFirstChange['records'],
    events: true,
    syncState: false,
  });
  const boards = new Map<string, { id: string }[] | null>([
    ['a', [{ id: 'a-1' }, { id: 'a-2' }]],
    ['b', [{ id: 'b-1' }]],
    ['not-held', null],
  ]);

  it('regression: a change with no detail touches every board read', () => {
    expect(boardsTouchedBy(undefined, boards).sort()).toEqual(['a', 'b', 'not-held']);
  });

  it('regression: an edit of a known object touches only its board', () => {
    expect(boardsTouchedBy(change({ [CANVAS_OBJECT]: ['a-2'] }), boards)).toEqual(['a']);
  });

  it('regression: a header write touches that board, held or not', () => {
    expect(boardsTouchedBy(change({ [CANVAS_BOARD]: ['not-held'] }), boards)).toEqual(['not-held']);
  });

  it('regression: a new object (an id no board lists) touches every held board', () => {
    expect(boardsTouchedBy(change({ [CANVAS_OBJECT]: ['new-1'] }), boards).sort()).toEqual(['a', 'b']);
  });

  it('regression: a change to other records touches nothing', () => {
    expect(boardsTouchedBy(change({ 'canvas-timeline': ['m-1'] }), boards)).toEqual([]);
  });
});
