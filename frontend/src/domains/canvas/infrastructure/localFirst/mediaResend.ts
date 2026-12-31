/**
 * SEND A REFUSED MEDIA MANIFEST ONCE MORE — for a device that holds manifests the server used to refuse.
 *
 * The server refused a manifest naming no object, or a recorder's MIME parameters, as invalid
 * (`canvas_media_invalid`), for good: the `create` is dead-lettered and every card that shows the media
 * waits behind it. It takes them now, but a dead letter is never re-sent. The journal's own rule replaces
 * it: a card waiting on a media row follows the NEWEST creating write of that row
 * (`dependencyGraph.resolveDependency`), so one fresh `create` puts the manifest and its cards back in
 * the queue. When it is accepted the refused one is settled with it (`acknowledgeAccepted`).
 *
 * ONCE PER ROW: the fresh event carries the row's resend key, and a row whose journal already holds that
 * key, waiting or refused again, is left alone. So a second refusal is final and nothing loops.
 */

import { isImported, scanPendingOfRow, type JournalEvent, type LocalFirstStore, type LocalFirstTransaction, type LocalRecord } from '@builderforce/local-first';
import { appendRecordEvent } from './boardJournal';
import { CANVAS_MEDIA, syncedMediaPayload, type MediaPayload } from './boardRecords';

/** The refusal this answers. */
export const MEDIA_REFUSED = 'canvas_media_invalid';
/** The most rows one start queues again; the rest follow on the next. */
export const MAX_RESENDS_PER_START = 200;

/** The idempotency key of a media row's one resend. */
export const mediaResendKey = (mediaId: string): string => `${CANVAS_MEDIA}:${mediaId}:resend`;

const isRefusedCreate = (event: Readonly<JournalEvent>): boolean =>
  event.entityType === CANVAS_MEDIA && event.operation === 'create' && event.deadLetter?.reason === MEDIA_REFUSED;

/** Whether the row's journal holds nothing but refused writes, none of them the resend. */
async function mayResend(tx: LocalFirstTransaction, mediaId: string): Promise<boolean> {
  let may = true;
  await scanPendingOfRow(tx, mediaId, (event) => {
    if (event.entityType === CANVAS_MEDIA && (!event.deadLetter || event.idempotencyKey === mediaResendKey(mediaId))) may = false;
  });
  return may;
}

/** Up to `limit` uploaded media rows whose manifest was refused and not sent again yet. */
async function resendable(tx: LocalFirstTransaction, limit: number): Promise<LocalRecord<MediaPayload>[]> {
  if (tx.pendingCount?.().dead === 0) return [];
  const refused = new Set<string>();
  await tx.scanPending((event) => { if (isRefusedCreate(event)) refused.add(event.clientEntityId); });
  const rows: LocalRecord<MediaPayload>[] = [];
  for (const mediaId of refused) {
    if (rows.length >= limit) break;
    const media = await tx.get<MediaPayload>(CANVAS_MEDIA, mediaId);
    if (!media || media.deletedAt || media.payload.status !== 'uploaded') continue;
    if (isImported(await tx.mapping(CANVAS_MEDIA, mediaId, media.destination)) || !await mayResend(tx, mediaId)) continue;
    rows.push(media);
  }
  return rows;
}

/**
 * Queue one fresh `create` for each uploaded media row whose manifest was refused. Returns their ids.
 * Every start asks, and nearly none has any: it looks with a read first, because a write takes the tabs' lease.
 */
export async function resendRefusedMedia(store: LocalFirstStore, limit = MAX_RESENDS_PER_START): Promise<string[]> {
  if ((await store.read((tx) => resendable(tx, 1))).length === 0) return [];
  return store.transact(async (tx) => {
    const rows = await resendable(tx, limit);
    for (const media of rows) {
      await appendRecordEvent(tx, media, {
        boardId: media.payload.boardId,
        syncPayload: syncedMediaPayload(media.payload),
        idempotencyKey: mediaResendKey(media.id),
      });
    }
    return rows.map((media) => media.id);
  });
}
