// @vitest-environment jsdom
/**
 * A stored record another writer changed is a conflict only where both changed the SAME field:
 * a server's normalisation of this tab's push, a second writer's edit to another field, and the
 * Brain's turn mirror (last writer wins) are all merged silently.
 */
import { indexedDB } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import type { CanvasBoard } from '../../domain/canvasBoard';
import type { CanvasObject } from '../../domain/canvasObject';
import { listBoardConflicts } from './boardConflicts';
import { createBoard } from './boardCommit';
import { CANVAS_OBJECT } from './boardRecords';
import { readBoard } from './boardReplica';
import { openBoardSession } from './boardSession';
import { ACCOUNT, boardOf, openTestStore, sticky, testContext, uuid } from './boardTestkit';

const open: Array<{ close(): void }> = [];
afterEach(() => { for (const handle of open.splice(0)) handle.close(); });

const retitle = (board: CanvasBoard, id: string, title: string): CanvasBoard =>
  boardOf(board.nodes.map((node) => (node.id === id ? { ...node, data: { ...node.data, title } } : node)), board.edges);
const moved = (board: CanvasBoard, id: string, x: number): CanvasBoard =>
  boardOf(board.nodes.map((node) => (node.id === id ? { ...node, position: { ...node.position, x } } : node)), board.edges);
const nodeOf = (board: CanvasBoard, id: string): CanvasObject => board.nodes.find((node) => node.id === id)!;
const brainNode = (id: string): CanvasObject => ({ id, type: 'creation', position: { x: 400, y: 0 }, data: { kind: 'chat', title: 'Brain' } });
const withMirror = (board: CanvasBoard, id: string, mirror: Record<string, unknown>): CanvasBoard =>
  boardOf(board.nodes.map((node) => (node.id === id ? { ...node, data: { ...node.data, ...mirror } as CanvasObject['data'] } : node)), board.edges);

/** Two tabs of one device over one board holding a card and the Brain hub. */
async function twoTabs() {
  const name = `merge-${uuid()}`;
  const tabA = openTestStore(indexedDB, name, 'device-a');
  const tabB = openTestStore(indexedDB, name, 'device-a');
  open.push(tabA, tabB);
  const [boardId, x, brainId] = [uuid(), uuid(), uuid()];
  await createBoard(testContext(tabA), { boardId, destination: ACCOUNT,header: { title: 'Merge' }, board: boardOf([sticky(x, 0, 'X'), brainNode(brainId)]) });
  const startA = (await readBoard(tabA, boardId))!;
  const startB = (await readBoard(tabB, boardId))!;
  return {
    tabA, tabB, boardId, x, brainId, startA, startB,
    sessionA: openBoardSession(testContext(tabA), startA),
    sessionB: openBoardSession(testContext(tabB), startB),
  };
}

describe('field-level merge of a stored record another writer changed', () => {
  it('regression: a server-normalised echo of this tab\'s push does not conflict on the next local edit', async () => {
    const { tabA, boardId, x, startA, sessionA } = await twoTabs();
    await sessionA.commit({ board: retitle(startA.board, x, 'e1'), timeline: [] });
    // The server hands the pushed card back with a field of its own added (it normalised the payload).
    await tabA.transact(async (tx) => {
      const row = (await tx.get<{ content: Record<string, unknown> }>(CANVAS_OBJECT, x))!;
      await tx.put({
        ...row, version: row.version + 1, baseVersion: row.version,
        payload: { ...row.payload, content: { ...row.payload.content, normalised: true } },
        provenance: { deviceId: 'server', source: 'imported', evidence: 'server-observed' },
      }, row.version);
    });
    const committed = await sessionA.commit({ board: retitle(startA.board, x, 'e2'), timeline: [] });
    expect(committed.conflicts).toEqual([]);
    expect(committed.written).toBe(1);
    expect(await listBoardConflicts(tabA, boardId)).toEqual([]);
    const stored = (await tabA.read((tx) => tx.get<{ content: Record<string, unknown> }>(CANVAS_OBJECT, x)))!;
    expect(stored.payload.content).toMatchObject({ title: 'e2', normalised: true });
  });

  it('regression: disjoint-field edits by two writers merge', async () => {
    const { tabA, boardId, x, startA, startB, sessionA, sessionB } = await twoTabs();
    await sessionA.commit({ board: retitle(startA.board, x, 'A title'), timeline: [] });
    const committed = await sessionB.commit({ board: moved(startB.board, x, 250), timeline: [] });
    expect(committed.conflicts).toEqual([]);
    expect(committed.written).toBe(1);
    expect(await listBoardConflicts(tabA, boardId)).toEqual([]);
    const merged = nodeOf((await readBoard(tabA, boardId))!.board, x);
    expect(merged.data.title).toBe('A title');
    expect(merged.position.x).toBe(250);
  });

  it('regression: overlapping fields conflict, and only those', async () => {
    const { tabB, boardId, x, startA, startB, sessionA, sessionB } = await twoTabs();
    await sessionA.commit({ board: retitle(startA.board, x, 'A title'), timeline: [] });
    const mine = moved(retitle(startB.board, x, 'B title'), x, 90);
    const committed = await sessionB.commit({ board: mine, timeline: [] });
    expect(committed.conflicts).toEqual([x]);
    expect(committed.written).toBe(0);
    expect(await listBoardConflicts(tabB, boardId)).toHaveLength(1);
    expect(nodeOf((await readBoard(tabB, boardId))!.board, x).data.title).toBe('A title');
  });

  it('regression: two collaborators settling Brain turns is no conflict, and the last settled turn wins', async () => {
    const { tabA, boardId, brainId, startA, startB, sessionA, sessionB } = await twoTabs();
    const turn = (answer: string) => ({ messages: [{ role: 'user', content: answer, createdAt: 't' }], trace: [{ answer }], brainRunning: false, aiResponse: answer });
    const a = await sessionA.commit({ board: withMirror(startA.board, brainId, turn('from A')), timeline: [] });
    const b = await sessionB.commit({ board: withMirror(startB.board, brainId, turn('from B')), timeline: [] });
    expect([a.conflicts, b.conflicts]).toEqual([[], []]);
    expect(b.written).toBe(1);
    // No conflict was kept, so no "No field differs" card can be listed.
    expect(await listBoardConflicts(tabA, boardId)).toEqual([]);
    expect(nodeOf((await readBoard(tabA, boardId))!.board, brainId).data).toMatchObject({ aiResponse: 'from B' });
  });
});
