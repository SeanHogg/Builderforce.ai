/**
 * THE OBJECTS OF MANY BOARDS — what a list (the library staging its apps) needs of the boards this
 * device holds: their objects only, in ONE read, and which of them a store change made stale.
 * Split from `boardReplica.ts` (the one-board reads and the server's writes), which it reads through.
 */

import type { LocalFirstChange, LocalFirstStore, LocalFirstTransaction, LocalRecord } from '@builderforce/local-first';
import { boardFromPersistedGraph, type CanvasBoard } from '../../domain/canvasBoard';
import { CANVAS_BOARD, CANVAS_OBJECT, type BoardPayload, type ObjectPayload } from './boardRecords';
import { objectRecordsOf } from './boardChildren';
import { graphOf } from './boardReplica';

/** What {@link readBoardObjects} found: each held board's objects, and each board whose read failed. */
export interface BoardObjectsRead {
  nodes: Map<string, CanvasBoard['nodes']>;
  failed: { boardId: string; error: unknown }[];
}

/** A board's live object records, or undefined when this device does not hold it (or deleted it). */
async function liveObjectRecordsOf(tx: LocalFirstTransaction, boardId: string): Promise<LocalRecord<ObjectPayload>[] | undefined> {
  const header = await tx.get<BoardPayload>(CANVAS_BOARD, boardId);
  if (!header || header.deletedAt) return undefined;
  return objectRecordsOf(tx, boardId);
}

/** The DECODE step: object records → the board's nodes. Pure, so it runs outside any transaction. */
const nodesOf = (objects: readonly LocalRecord<ObjectPayload>[]): CanvasBoard['nodes'] =>
  boardFromPersistedGraph(graphOf(objects, [])).board.nodes;

/**
 * The OBJECTS of many boards in ONE read transaction — no connections, transcript or media, and no
 * transcript sort — where `readBoard` would read each whole board. A board the device does not hold
 * (or deleted) is simply absent; a board whose read or decode fails is listed in `failed` and the
 * others still answer.
 *
 * ONE failing board can never take the others down: each board's read settles on its own inside the
 * transaction (a failed read is caught there, so it never fails the transaction), and decoding — the
 * step a malformed record throws in — runs per board AFTER the transaction, each in its own `try`.
 */
export async function readBoardObjects(store: LocalFirstStore, boardIds: readonly string[]): Promise<BoardObjectsRead> {
  const settled = await store.read((tx) => Promise.allSettled(boardIds.map((boardId) => liveObjectRecordsOf(tx, boardId))));
  const read: BoardObjectsRead = { nodes: new Map(), failed: [] };
  settled.forEach((result, index) => {
    const boardId = boardIds[index]!;
    if (result.status === 'rejected') {
      read.failed.push({ boardId, error: result.reason });
      return;
    }
    if (!result.value) return;
    try {
      read.nodes.set(boardId, nodesOf(result.value));
    } catch (error) {
      read.failed.push({ boardId, error });
    }
  });
  return read;
}

/**
 * Which of `boards` (each with the objects last read for it, or null when not held) a store change
 * touched: its header, or one of its objects. An object id no board lists is a NEW object, and its
 * board is not known without a read, so every held board counts as touched; a change with no detail
 * (a host that reloaded the whole store) touches them all. Pure: the caller drops these and re-reads.
 */
export function boardsTouchedBy(
  change: LocalFirstChange | undefined,
  boards: ReadonlyMap<string, readonly { id: string }[] | null>,
): string[] {
  if (!change) return [...boards.keys()];
  const headers = change.records.get(CANVAS_BOARD);
  const objects = change.records.get(CANVAS_OBJECT);
  const known = new Set<string>();
  const touched = new Set<string>();
  for (const [boardId, nodes] of boards) {
    if (headers?.has(boardId)) touched.add(boardId);
    for (const node of nodes ?? []) {
      known.add(node.id);
      if (objects?.has(node.id)) touched.add(boardId);
    }
  }
  if (objects && [...objects].some((id) => !known.has(id))) {
    for (const [boardId, nodes] of boards) if (nodes) touched.add(boardId);
  }
  return [...touched];
}
