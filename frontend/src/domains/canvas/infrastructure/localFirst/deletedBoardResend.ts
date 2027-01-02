/**
 * SEND AGAIN WHAT WAS CHANGED WHILE A BOARD WAS DELETED — for a board that is back in the workspace.
 *
 * The workspace refuses every write on a deleted board for good (`BOARD_DELETED_CODE`), so those writes are dead letters and are never
 * sent again by themselves. Once the board is back each row is queued once more, as it is on this device now: a canvas write carries the
 * row's whole value, so one write takes the place of all its refused ones.
 */

import { dropPending, settleRefusedWrites, type JournalEvent, type LocalFirstStore, type LocalFirstTransaction } from '@builderforce/local-first';
import type { SentBoardHeader } from './boardChange';
import { appendRecordEvent } from './boardJournal';
import { CANVAS_BOARD, boardCreateKey, syncedBoardPayload, type BoardPayload } from './boardRecords';
import { BOARD_DELETED_CODE, isEventOfBoard } from './boardSyncOutcome';
import { unuploadedMediaIn } from './heldBackRows';
import { eventOptionsOf } from './mediaResend';

type WaitingWrite = Readonly<JournalEvent>;

/** The writes of each row of the board that has a refused one, in the order they were made. */
async function refusedRows(tx: LocalFirstTransaction, boardId: string): Promise<WaitingWrite[][]> {
  if (tx.pendingCount?.().dead === 0) return [];
  const ofBoard = isEventOfBoard(boardId), rows = new Map<string, WaitingWrite[]>();
  await tx.scanPending((event) => {
    if (!ofBoard(event)) return;
    const key = `${event.entityType}:${event.clientEntityId}`, writes = rows.get(key);
    if (writes) writes.push(event);
    else rows.set(key, [event]);
  });
  return [...rows.values()]
    .filter((writes) => writes.some((event) => event.deadLetter?.reason === BOARD_DELETED_CODE))
    .map((writes) => [...writes].sort((a, b) => a.localSequence - b.localSequence))
    .sort(([a], [b]) => a!.localSequence - b!.localSequence);
}

/** A header the workspace has already: as it is now, over the name and the folder the first refused change knew. */
function changedHeader(payload: BoardPayload, first: WaitingWrite): SentBoardHeader {
  const { titleWas, folderWas } = (first.payload ?? {}) as Partial<SentBoardHeader>;
  return { ...syncedBoardPayload(payload), ...(titleWas !== undefined && { titleWas }), ...(folderWas !== undefined && { folderWas }) };
}

/** Queues the board's refused changes again. Returns the ids of the rows; none where nothing was refused. */
export async function resendAfterReturn(store: LocalFirstStore, boardId: string): Promise<string[]> {
  // A read first: a write takes the tabs' lease.
  if ((await store.read((tx) => refusedRows(tx, boardId))).length === 0) return [];
  return store.transact(async (tx) => {
    const sent: string[] = [], createKey = boardCreateKey(boardId);
    for (const writes of await refusedRows(tx, boardId)) {
      const first = writes[0]!, row = await tx.get(first.entityType, first.clientEntityId);
      // One held back for its media is sent by the upload queue.
      if (!row || (!row.deletedAt && (await unuploadedMediaIn(tx, row.payload)).length > 0)) continue;
      const known = first.entityType === CANVAS_BOARD && await tx.mapping(CANVAS_BOARD, row.id, row.destination) !== undefined;
      const dependsOn = [...new Set(writes.flatMap((event) => event.dependsOn))].filter((key) => key !== createKey);
      await dropPending(tx, row);
      await settleRefusedWrites(tx, row);
      await appendRecordEvent(tx, row, {
        ...eventOptionsOf(row), dependsOn,
        ...(known && { syncPayload: changedHeader(row.payload as BoardPayload, first) }),
        ...(row.deletedAt && { deleted: true }),
      });
      sent.push(row.id);
    }
    return sent;
  });
}
