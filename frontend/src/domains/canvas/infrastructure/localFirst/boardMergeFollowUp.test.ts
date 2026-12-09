// @vitest-environment jsdom
/**
 * After a silent merge the stored row holds the OTHER writer's fields, but this tab's screen (and its
 * session's base) still show the older value: the next edit of the same row must merge again, never
 * write the screen's older value over them.
 */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import type { CanvasBoard } from '../../domain/canvasBoard';
import { createBoard } from './boardCommit';
import { listBoardConflicts } from './boardConflicts';
import { readBoard } from './boardReplica';
import { openBoardSession } from './boardSession';
import { ACCOUNT, boardOf, link, openTestStore, sticky, testContext, uuid } from './boardTestkit';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

const patch = (board: CanvasBoard, id: string, data: Record<string, unknown>): CanvasBoard =>
  boardOf(board.nodes.map((node) => (node.id === id ? { ...node, data: { ...node.data, ...data } as typeof node.data } : node)), board.edges);
const dataOf = (board: CanvasBoard, id: string) => board.nodes.find((node) => node.id === id)!.data as Record<string, unknown>;

async function twoTabs(withEdge = false) {
  const name = `follow-${uuid()}`;
  const tabA = openTestStore(indexedDB, name, 'device-a');
  const tabB = openTestStore(indexedDB, name, 'device-a');
  open.push(tabA, tabB);
  const [boardId, x, y, edge] = [uuid(), uuid(), uuid(), uuid()];
  await createBoard(testContext(tabA), {
    boardId, destination: ACCOUNT, header: { title: 'Follow' },
    board: boardOf([sticky(x, 0, 'X'), sticky(y, 200, 'Y')], withEdge ? [link(edge, x, y)] : []),
  });
  const startA = (await readBoard(tabA, boardId))!;
  const startB = (await readBoard(tabB, boardId))!;
  return {
    tabA, boardId, x, edge, startA, startB,
    sessionA: openBoardSession(testContext(tabA), startA),
    sessionB: openBoardSession(testContext(tabB), startB),
  };
}

describe('after a silent merge', () => {
  it('regression: a second edit after a silent merge keeps the other writer\'s field', async () => {
    const { tabA, boardId, x, startA, startB, sessionA, sessionB } = await twoTabs();
    await sessionB.commit({ board: patch(startB.board, x, { color: 'pink' }), timeline: [] });
    const first = await sessionA.commit({ board: patch(startA.board, x, { title: 'first' }), timeline: [] });
    expect(first.conflicts).toEqual([]);
    expect(Object.keys(first.merged)).toEqual([x]);
    // The screen still has no colour: the next edit is made over that older board.
    const second = await sessionA.commit({ board: patch(startA.board, x, { title: 'second' }), timeline: [] });
    expect(second.conflicts).toEqual([]);
    expect(await listBoardConflicts(tabA, boardId)).toEqual([]);
    expect(dataOf((await readBoard(tabA, boardId))!.board, x)).toMatchObject({ title: 'second', color: 'pink' });
  });

  it('says the store moved on until the screen has been rebased onto it', async () => {
    const { tabA, boardId, x, startA, startB, sessionA, sessionB } = await twoTabs();
    await sessionB.commit({ board: patch(startB.board, x, { color: 'pink' }), timeline: [] });
    await sessionA.commit({ board: patch(startA.board, x, { title: 'first' }), timeline: [] });
    const replica = (await readBoard(tabA, boardId))!;
    expect(sessionA.changedExternally(replica)).toBe(true);
    sessionA.rebase(replica);
    expect(sessionA.changedExternally(replica)).toBe(false);
  });

  it('regression: concurrent edits to different fields of one connection merge', async () => {
    const { tabA, boardId, edge, startA, startB, sessionA, sessionB } = await twoTabs(true);
    const relabel = (board: CanvasBoard, label: string): CanvasBoard => boardOf(board.nodes, board.edges.map((e) => (e.id === edge ? { ...e, label } : e)));
    const rekind = (board: CanvasBoard): CanvasBoard => boardOf(board.nodes, board.edges.map((e) => (e.id === edge ? { ...e, data: { ...e.data, connectionKind: 'dependency' } } : e)));
    await sessionB.commit({ board: rekind(startB.board), timeline: [] });
    const committed = await sessionA.commit({ board: relabel(startA.board, 'because'), timeline: [] });
    expect(committed.conflicts).toEqual([]);
    expect(await listBoardConflicts(tabA, boardId)).toEqual([]);
    const stored = (await readBoard(tabA, boardId))!.board.edges.find((e) => e.id === edge)!;
    expect(stored.data).toMatchObject({ connectionKind: 'dependency' });
  });
});
