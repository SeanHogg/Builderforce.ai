/**
 * THE HEADER OF ONE BOARD — its name, mode, role and destination, read as the single record it is, without
 * the objects, connections and transcript `readBoard` brings.
 */

import type { LocalFirstChange, LocalFirstStore, LocalFirstTransaction, LocalRecord } from '@builderforce/local-first';
import { CANVAS_BOARD, type BoardPayload } from './boardRecords';

export type BoardHeader = LocalRecord<BoardPayload>;

/** The board's header, or undefined when this device does not hold the board (or deleted it). */
export async function liveHeaderOf(tx: LocalFirstTransaction, boardId: string): Promise<BoardHeader | undefined> {
  const header = await tx.get<BoardPayload>(CANVAS_BOARD, boardId);
  return header && !header.deletedAt ? header : undefined;
}

/** {@link liveHeaderOf} in a read of its own. */
export async function readBoardHeader(store: LocalFirstStore, boardId: string): Promise<BoardHeader | undefined> {
  return store.read((tx) => liveHeaderOf(tx, boardId));
}

/** Whether a store change may have written this board's header; a change with no detail may have written anything. */
export const touchesHeader = (change: LocalFirstChange | undefined, boardId: string): boolean =>
  !change || change.records.get(CANVAS_BOARD)?.has(boardId) === true;
