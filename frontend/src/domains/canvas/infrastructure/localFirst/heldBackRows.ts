/**
 * ROWS HELD BACK FOR THEIR MEDIA — the one rule for "changed here, not sent yet, and not in the journal".
 *
 * A row that names media whose bytes are not uploaded is written WITHOUT a journal event
 * (`boardJournal.writeRecord`): the server must never hold an object pointing at a blob it cannot serve.
 * The upload queue journals it, rewritten, once the media is uploaded. Until then the row is as unsynced
 * as one with a pending event, but no event says so. Everything that asks "does this device still owe the
 * server this row?" therefore asks for its pending events AND for the rows found here.
 *
 * Media whose upload has FAILED for good still holds its rows back: a person can retry it
 * (`BoardMediaIssues`), and until then this device has the only copy.
 *
 * Cheap by construction: the media waiting for its upload is read ONCE, and where there is none (nearly
 * always) no other row is looked at.
 */

import { destinationKey, selectPendingOf, selectRecords, type EntityDestination, type LocalFirstTransaction, type LocalRecord } from '@builderforce/local-first';
import { childRecordsOf } from './boardChildren';
import { CANVAS_MEDIA, mediaIdsIn, type EdgePayload, type MediaPayload, type ObjectPayload, type TimelinePayload } from './boardRecords';

/** Whether a manifest's bytes are still only on this device. */
const awaitsUpload = (media: Readonly<LocalRecord<MediaPayload>>): boolean => !media.deletedAt && media.payload.status !== 'uploaded';

/** The media a payload names that is not uploaded yet — the reason its event must wait. */
export async function unuploadedMediaIn(tx: LocalFirstTransaction, payload: unknown): Promise<string[]> {
  const waiting: string[] = [];
  for (const mediaId of mediaIdsIn(payload)) {
    const media = await tx.get<MediaPayload>(CANVAS_MEDIA, mediaId);
    if (media && awaitsUpload(media)) waiting.push(mediaId);
  }
  return waiting;
}

/** Every media id on this device whose upload has not finished. Of any board: a card may name another board's media. */
export async function mediaAwaitingUpload(tx: LocalFirstTransaction): Promise<ReadonlySet<string>> {
  return new Set((await selectRecords<MediaPayload>(tx, CANVAS_MEDIA, awaitsUpload)).map((media) => media.id));
}

export type HeldBackRow = LocalRecord<ObjectPayload> | LocalRecord<EdgePayload> | LocalRecord<TimelinePayload>;

/** Whether the server has the row, or is about to be sent it. */
export const isSent = async (tx: LocalFirstTransaction, row: LocalRecord): Promise<boolean> =>
  (await tx.mapping(row.entityType, row.id, row.destination)) !== undefined
  || (await selectPendingOf(tx, row.entityType, row.id, undefined, row.destination)).length > 0;

/**
 * The board's live rows held back for their media. A caller that asks about several boards in one
 * transaction reads `waiting` once and passes it.
 *
 * A message is sent once and cannot be changed on the server, so one that was sent before its media was here
 * has nothing more to send: it is not held back, and its upload does not write it again.
 */
export async function heldBackRowsOf(
  tx: LocalFirstTransaction,
  boardId: string,
  waiting?: ReadonlySet<string>,
): Promise<HeldBackRow[]> {
  const media = waiting ?? await mediaAwaitingUpload(tx);
  if (media.size === 0) return [];
  const { objects, edges, timeline } = await childRecordsOf(tx, boardId);
  const namesWaiting = (row: LocalRecord): boolean => mediaIdsIn(row.payload).some((id) => media.has(id));
  const rows: HeldBackRow[] = [...objects, ...edges].filter(namesWaiting);
  for (const message of timeline) if (namesWaiting(message) && !await isSent(tx, message)) rows.push(message);
  return rows;
}

/** How many of the board's rows `destination` is still to be sent once their media is uploaded: none of an unbound board. */
export async function countHeldBack(tx: LocalFirstTransaction, boardId: string, destination: EntityDestination): Promise<number> {
  if (destination.kind !== 'bound') return 0;
  const home = destinationKey(destination);
  return (await heldBackRowsOf(tx, boardId)).filter((row) => destinationKey(row.destination) === home).length;
}
