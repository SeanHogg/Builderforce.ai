/**
 * When a canvas write the server REFUSED for good is settled: something has taken its place.
 *
 * A canvas write carries its row's whole value. So once the server accepts a later write of the row, or
 * the server's own value is read in over it, the refused write says nothing about the row any more and
 * leaves the journal. "Later" is the local sequence, the order the writes were made in; the base version
 * of a queued write is a prediction, and two writes refused in a row each predict one more.
 *
 * Other record types keep their refused writes as the audit record (`requeueJournalDeadLetter.ts`).
 */

import { isCanvasEntityType } from './canvasPush.js';
import { scanPendingOfRow } from './pendingQueries.js';
import type { EntityDestination, JournalEvent, LocalRecord } from './records.js';
import type { LocalFirstTransaction } from './storeContract.js';

/** Settle the refused canvas writes of one row: all of them, or those made before local sequence `before`. */
export async function settleRefusedWrites(
  tx: LocalFirstTransaction,
  row: Pick<LocalRecord, 'entityType' | 'id' | 'destination'>,
  before = Number.POSITIVE_INFINITY,
): Promise<void> {
  if (!isCanvasEntityType(row.entityType) || tx.pendingCount?.().dead === 0) return;
  const refused: string[] = [];
  await scanPendingOfRow(tx, row.id, (event) => {
    if (event.deadLetter && event.entityType === row.entityType && event.localSequence < before) refused.push(event.eventId);
  }, row.destination);
  if (refused.length > 0) await tx.acknowledge(refused);
}

/** Acknowledge the `accepted` events (ids) of `batch`, and settle the refused writes each one replaced. */
export async function acknowledgeAccepted(
  tx: LocalFirstTransaction,
  batch: readonly JournalEvent[],
  accepted: readonly string[],
  destination: EntityDestination,
): Promise<void> {
  const ids = new Set(accepted);
  for (const { eventId, entityType, clientEntityId, localSequence } of batch) {
    if (ids.has(eventId)) await settleRefusedWrites(tx, { entityType, id: clientEntityId, destination }, localSequence);
  }
  await tx.acknowledge(accepted);
}
