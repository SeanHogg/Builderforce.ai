/**
 * WHAT THE SERVER SAID ABOUT A BOARD — read from the store, never from an HTTP response.
 *
 * Studio no longer calls `POST /claim`; a board reaches the server as journal events, and the
 * server's answer comes back as a receipt and a mapping. Two facts matter to the surfaces:
 *
 *   - ACCEPTED: the board has a server mapping. That is when "what I was working on" may point at it
 *     (`rememberLastCanvas`) — not when the bind was merely enqueued.
 *   - REFUSED FOR THE PLAN: the board's creating event came back `rejected` with the workspace's
 *     session-quota code. The board stays on the device, unbound-pending, and the existing upgrade UI
 *     (the one `PlanLimitWall`) is shown from this fact. An upgrade lets the same held event through.
 */

import type { EntityDestination, LocalFirstStore } from '@builderforce/local-first';
import { CANVAS_BOARD, boardCreateKey } from './boardRecords';

/** The code the canvas importer answers with when the workspace is over its saved-board limit. */
export const BOARD_PLAN_LIMIT_CODE = 'CREATION_SESSION_QUOTA';

/** Whether the server has accepted this board (it holds a mapping for it). */
export async function isBoardAccepted(store: LocalFirstStore, boardId: string, destination: EntityDestination): Promise<boolean> {
  return store.read(async (tx) => (await tx.mapping(CANVAS_BOARD, boardId, destination)) !== undefined);
}

/** Whether this device holds the board at all. One it does not hold is the server's (or not read in yet). */
export async function isBoardOnDevice(store: LocalFirstStore, boardId: string): Promise<boolean> {
  return store.read(async (tx) => {
    const header = await tx.get(CANVAS_BOARD, boardId);
    return !!header && !header.deletedAt;
  });
}

/**
 * How many events of THIS board `destination` is still owed: the header's own, and every child's (each
 * waits on the board's creating write). A dead-lettered event is never sent again, so it is not owed.
 */
export async function countBoardOwed(store: LocalFirstStore, boardId: string, destination: EntityDestination): Promise<number> {
  const createKey = boardCreateKey(boardId);
  return store.read(async (tx) => {
    let owed = 0;
    await tx.scanPending((event) => {
      if (!event.deadLetter && (event.clientEntityId === boardId || event.dependsOn.includes(createKey))) owed += 1;
    }, destination);
    return owed;
  });
}

/** Whether the board's creation was refused for the workspace's plan, and not accepted since. */
export async function isBoardPlanLimited(store: LocalFirstStore, boardId: string, destination: EntityDestination): Promise<boolean> {
  if (await isBoardAccepted(store, boardId, destination)) return false;
  const { receipts } = await store.export();
  return receipts.some((receipt) =>
    receipt.entityType === CANVAS_BOARD
    && receipt.clientEntityId === boardId
    && receipt.status === 'rejected'
    && (receipt.detail ?? '').includes(BOARD_PLAN_LIMIT_CODE));
}
