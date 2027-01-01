// @vitest-environment jsdom
import { indexedDB } from 'fake-indexeddb';
import { expect, it } from 'vitest';
import { createBoard } from './boardCommit';
import { readBoard } from './boardReplica';
import { activeBoardSession, openBoardSession } from './boardSession';
import { ACCOUNT, boardOf, openTestStore, sticky, testContext, uuid } from './boardTestkit';

/* regression: the last write of a board that was closed already left a session open that nothing ever closed. */
it('regression: the last write of a closed board goes through, and no other writer of the tab is given its session', async () => {
  const store = openTestStore(indexedDB, `closed-${uuid()}`);
  const ctx = testContext(store), boardId = uuid(), note = uuid();
  await createBoard(ctx, { boardId, destination: ACCOUNT, header: { title: 'Board' }, board: boardOf([]) });
  const last = openBoardSession(ctx, (await readBoard(store, boardId))!, false);
  expect(activeBoardSession(boardId)).toBeUndefined();
  await last.commit({ board: boardOf([sticky(note, 0)]), timeline: [] });
  expect((await readBoard(store, boardId))!.board.nodes.map((node) => node.id)).toEqual([note]);
  const shared = openBoardSession(ctx, (await readBoard(store, boardId))!);
  last.dispose();
  expect(activeBoardSession(boardId)).toBe(shared);
  shared.dispose();
  expect(activeBoardSession(boardId)).toBeUndefined();
  store.close();
});
