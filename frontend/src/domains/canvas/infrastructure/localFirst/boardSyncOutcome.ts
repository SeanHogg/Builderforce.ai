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

import type { EntityDestination, JournalEvent, LocalFirstStore } from '@builderforce/local-first';
import { CANVAS_BOARD, CANVAS_EDGE, CANVAS_OBJECT, boardCreateKey, type EdgePayload } from './boardRecords';
import { readBoardHeader } from './boardHeader';
import { countHeldBack } from './heldBackRows';

/** The code the canvas importer answers with when the workspace is over its saved-board limit. */
export const BOARD_PLAN_LIMIT_CODE = 'CREATION_SESSION_QUOTA';

/** Whether the server has accepted this board (it holds a mapping for it). */
export async function isBoardAccepted(store: LocalFirstStore, boardId: string, destination: EntityDestination): Promise<boolean> {
  return store.read(async (tx) => (await tx.mapping(CANVAS_BOARD, boardId, destination)) !== undefined);
}

/** Whether this device holds the board at all. One it does not hold is the server's (or not read in yet). */
export async function isBoardOnDevice(store: LocalFirstStore, boardId: string): Promise<boolean> {
  return (await readBoardHeader(store, boardId)) !== undefined;
}

/** What `destination` is still owed of one board. */
export interface BoardOwed {
  /** Events waiting in the journal: the header's own, and every child's (each waits on the board's creating write). */
  events: number;
  /** Rows with no event yet, held back until their media is uploaded (`heldBackRows.ts`). */
  heldBack: number;
}

/** What is still owed of THIS board. A dead-lettered event is never sent again, so it is not owed. */
export async function boardOwed(store: LocalFirstStore, boardId: string, destination: EntityDestination): Promise<BoardOwed> {
  const ofBoard = isEventOfBoard(boardId);
  return store.read(async (tx) => {
    let events = 0;
    await tx.scanPending((event) => {
      if (!event.deadLetter && ofBoard(event)) events += 1;
    }, destination);
    return { events, heldBack: await countHeldBack(tx, boardId, destination) };
  });
}

/** {@link boardOwed} as one number: a board is saved only when it is zero. */
export async function countBoardOwed(store: LocalFirstStore, boardId: string, destination: EntityDestination): Promise<number> {
  const { events, heldBack } = await boardOwed(store, boardId, destination);
  return events + heldBack;
}

/** Whether a journal event is the board's own or one of its children's. */
export const isEventOfBoard = (boardId: string) => {
  const createKey = boardCreateKey(boardId);
  return (event: Readonly<JournalEvent>): boolean => event.clientEntityId === boardId || event.dependsOn.includes(createKey);
};

/** The answer to every write on a board that was deleted in the workspace. */
export const BOARD_DELETED_CODE = 'canvas_board_deleted';

/** Why what this device shows of a board is not what the server has: the board was deleted there, or a change of it was refused. */
export type BoardRefusal = 'deleted' | 'refusal';

/**
 * Whether the server refused a change of THIS board for good and nothing has taken its place, and why: what this
 * device shows is then not what the server has. A later write of the same row the server accepted, or the
 * server's own value read in over it, takes the refused change's place and settles it in the journal
 * (`settleRefusedWrites`), so it is no longer there to be found. The refused event's `baseVersion` says
 * nothing here: it was predicted when the change was made.
 *
 * An API from before answers a change of a deleted board's header as a conflict, which waits: the held event keeps why (`holdDetail`).
 * This is asked on every change of the sync status, so it reads the journal only, never the whole store.
 */
export async function boardRefusal(store: LocalFirstStore, boardId: string, destination: EntityDestination): Promise<BoardRefusal | undefined> {
  const ofBoard = isEventOfBoard(boardId);
  return store.read(async (tx) => {
    const refused: Array<Pick<JournalEvent, 'entityType' | 'clientEntityId' | 'deadLetter'>> = [];
    let heldOverDeleted = false;
    await tx.scanPending((event) => {
      if (event.deadLetter && ofBoard(event)) refused.push(event);
      else if (event.entityType === CANVAS_BOARD && event.clientEntityId === boardId && event.holdDetail === 'entity_deleted') heldOverDeleted = true;
    }, destination);
    if (heldOverDeleted) return 'deleted';
    let refusal: BoardRefusal | undefined;
    for (const { entityType, clientEntityId, deadLetter } of refused) {
      const row = await tx.get(entityType, clientEntityId);
      // Gone here: only a row the server still holds differs.
      if ((!row || row.deletedAt) && !await tx.mapping(entityType, clientEntityId, destination)) continue;
      if (deadLetter?.reason === BOARD_DELETED_CODE) return 'deleted';
      refusal = 'refusal';
    }
    return refusal;
  });
}

/** {@link boardRefusal}, whatever the reason. */
export const isBoardChangeRefused = async (store: LocalFirstStore, boardId: string, destination: EntityDestination): Promise<boolean> =>
  (await boardRefusal(store, boardId, destination)) !== undefined;

/** The answer to a change of an object somebody else is editing, or of a connection to one (`syncedObjectLock.ts`). */
const OBJECT_LOCKED_CODE = 'canvas_object_locked';

/**
 * The changes of this board that wait because somebody else is editing the object, by event id. A connection taken away with its own
 * object is left out: nobody asked for that one, and it goes when the object goes.
 */
export async function changesHeldByLock(store: LocalFirstStore, boardId: string, destination: EntityDestination): Promise<string[]> {
  const ofBoard = isEventOfBoard(boardId);
  return store.read(async (tx) => {
    const held: Array<Pick<JournalEvent, 'eventId' | 'entityType' | 'clientEntityId' | 'operation'>> = [];
    await tx.scanPending((event) => { if (!event.deadLetter && event.holdDetail === OBJECT_LOCKED_CODE && ofBoard(event)) held.push(event); }, destination);
    const isGone = async (objectId: string): Promise<boolean> => { const row = await tx.get(CANVAS_OBJECT, objectId); return !row || Boolean(row.deletedAt); };
    const asked: string[] = [];
    for (const event of held) {
      const edge = event.entityType === CANVAS_EDGE && event.operation === 'delete' ? await tx.get<EdgePayload>(CANVAS_EDGE, event.clientEntityId) : undefined;
      if (edge && (await isGone(edge.payload.source) || await isGone(edge.payload.target))) continue;
      asked.push(event.eventId);
    }
    return asked;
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
