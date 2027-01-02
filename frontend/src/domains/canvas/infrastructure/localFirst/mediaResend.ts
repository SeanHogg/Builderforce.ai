/**
 * SEND A REFUSED CANVAS ROW ONCE MORE — for a device that holds rows the server used to refuse.
 *
 * The server refused, as invalid and for good:
 *   - a media manifest naming no object, or a recorder's MIME parameters (`canvas_media_invalid`);
 *   - any canvas row naming an id this device DERIVED (`stableEntityId`, a version 8 UUID): imported media,
 *     and the boards, cards and connections an older board was moved here with (`canvas_*_invalid`).
 * The `create` is dead-lettered and every row that waits on it stays behind it. The server takes them now,
 * but a dead letter is never re-sent. The journal's own rule replaces it: a row waiting on another follows
 * the NEWEST creating write of that row (`dependencyGraph.resolveDependency`), so one fresh `create` puts it
 * and what waits on it back in the queue. When it is accepted the refused one is settled with it
 * (`acknowledgeAccepted`).
 *
 * ONCE PER ROW: the fresh event carries the row's resend key, and a row whose journal already holds that
 * key, waiting or refused again, is left alone. So a second refusal is final and nothing loops. The key's
 * number moves when the server starts to take what it refused before: the resend a device spent on the older
 * rule does not count against the newer one.
 */

import {
  dropPending, isImported, isLocalId, scanPendingOfRow,
  type JournalEvent, type LocalEntityType, type LocalFirstStore, type LocalFirstTransaction, type LocalRecord,
} from '@builderforce/local-first';
import { createdBoardPayload } from './boardChange';
import { appendRecordEvent } from './boardJournal';
import {
  CANVAS_BOARD, CANVAS_EDGE, CANVAS_MEDIA, CANVAS_OBJECT, CANVAS_TIMELINE, syncedMediaPayload,
  type BoardPayload, type MediaPayload,
} from './boardRecords';
import { unuploadedMediaIn } from './heldBackRows';

/** The refusal of a media manifest this answers. */
export const MEDIA_REFUSED = 'canvas_media_invalid';
/** The most rows one start queues again; the rest follow on the next. */
export const MAX_RESENDS_PER_START = 200;

/** What the server took last when this number moved: ids of any UUID version. */
const RESEND_ROUND = 2;
/** The idempotency key of a row's one resend. */
export const resendKey = (entityType: LocalEntityType, id: string): string => `${entityType}:${id}:resend${RESEND_ROUND}`;
export const mediaResendKey = (mediaId: string): string => resendKey(CANVAS_MEDIA, mediaId);

/** Whether an id was derived by `stableEntityId` (a version 8 UUID) rather than made at random. */
export const isDerivedId = (id: unknown): boolean => isLocalId(id) && id[14] === '8';

/** The refusal a row type is sent again for, and which of its refused rows. */
interface ResendRule {
  entityType: LocalEntityType;
  refusal: string;
  applies(row: LocalRecord): boolean;
}

const field = (row: LocalRecord, name: string): unknown => (row.payload as Record<string, unknown> | null)?.[name];

const MEDIA_RULE: ResendRule = {
  entityType: CANVAS_MEDIA, refusal: MEDIA_REFUSED, applies: (row) => (row.payload as MediaPayload).status === 'uploaded',
};
/** A row refused for something else than its ids names none derived, or is refused again and left. */
const DERIVED_ID_RULES: readonly ResendRule[] = [
  { entityType: CANVAS_BOARD, refusal: 'canvas_board_id_invalid', applies: (row) => isDerivedId(row.id) },
  { entityType: CANVAS_OBJECT, refusal: 'canvas_object_invalid', applies: (row) => isDerivedId(row.id) || isDerivedId(field(row, 'boardId')) },
  {
    entityType: CANVAS_EDGE,
    refusal: 'canvas_edge_invalid',
    applies: (row) => isDerivedId(row.id) || ['boardId', 'source', 'target'].some((name) => isDerivedId(field(row, name))),
  },
  // Every message id is derived, and the server compares it with its own: only the board it names was ever refused.
  { entityType: CANVAS_TIMELINE, refusal: 'canvas_timeline_invalid', applies: (row) => isDerivedId(field(row, 'boardId')) },
];

/**
 * Whether the row was not sent again yet and has no newer `create` waiting. A waiting edit does not count: the
 * server never took the row, so it can only answer that there is nothing to change, and {@link resend} replaces it.
 */
async function mayResend(tx: LocalFirstTransaction, { entityType, id }: LocalRecord): Promise<boolean> {
  let may = true;
  await scanPendingOfRow(tx, id, (event) => {
    if (event.entityType !== entityType) return;
    if ((event.operation === 'create' && !event.deadLetter) || event.idempotencyKey === resendKey(entityType, id)) may = false;
  });
  return may;
}

/** Up to `limit` live rows whose creating write was refused as a rule says, and which were not sent again yet. In the rules' order. */
async function resendable(tx: LocalFirstTransaction, rules: readonly ResendRule[], limit: number): Promise<LocalRecord[]> {
  if (tx.pendingCount?.().dead === 0) return [];
  const refused = new Map(rules.map((rule) => [rule, new Set<string>()]));
  const isRefusedBy = (event: Readonly<JournalEvent>, rule: ResendRule): boolean =>
    event.entityType === rule.entityType && event.operation === 'create' && event.deadLetter?.reason === rule.refusal;
  await tx.scanPending((event) => {
    for (const [rule, ids] of refused) if (isRefusedBy(event, rule)) ids.add(event.clientEntityId);
  });
  const rows: LocalRecord[] = [];
  for (const [rule, ids] of refused) {
    for (const id of ids) {
      if (rows.length >= limit) return rows;
      const row = await tx.get(rule.entityType, id);
      if (!row || row.deletedAt || !rule.applies(row)) continue;
      if (isImported(await tx.mapping(row.entityType, id, row.destination)) || !await mayResend(tx, row)) continue;
      // Held back for media still to upload: the upload queue sends it.
      if ((await unuploadedMediaIn(tx, row.payload)).length > 0) continue;
      rows.push(row);
    }
  }
  return rows;
}

/** What a row's event carries: its payload without this device's own fields, and the board it waits on. */
export function eventOptionsOf(row: LocalRecord): { boardId?: string; syncPayload?: unknown } {
  if (row.entityType === CANVAS_BOARD) return { syncPayload: createdBoardPayload(row.payload as BoardPayload) };
  const boardId = field(row, 'boardId') as string;
  return row.entityType === CANVAS_MEDIA ? { boardId, syncPayload: syncedMediaPayload(row.payload as MediaPayload) } : { boardId };
}

/** Every start asks, and nearly none has any: it looks with a read first, because a write takes the tabs' lease. */
async function resend(store: LocalFirstStore, rules: readonly ResendRule[], limit: number): Promise<string[]> {
  if ((await store.read((tx) => resendable(tx, rules, 1))).length === 0) return [];
  return store.transact(async (tx) => {
    const rows = await resendable(tx, rules, limit);
    for (const row of rows) {
      // First: while an edit waits, the fresh write would be one more `update`. The `create` carries the row as it is
      // now, edits included, and whatever waited on an edit follows the row's newest creating write.
      await dropPending(tx, row);
      await appendRecordEvent(tx, row, { ...eventOptionsOf(row), idempotencyKey: resendKey(row.entityType, row.id) });
    }
    return rows.map((row) => row.id);
  });
}

/** Queue one fresh `create` for each uploaded media row whose manifest was refused. Returns their ids. */
export const resendRefusedMedia = (store: LocalFirstStore, limit = MAX_RESENDS_PER_START): Promise<string[]> => resend(store, [MEDIA_RULE], limit);

/** Queue one fresh `create` for each board, card, connection and message refused for a derived id. Returns their ids. */
export const resendRefusedIds = (store: LocalFirstStore, limit = MAX_RESENDS_PER_START): Promise<string[]> => resend(store, DERIVED_ID_RULES, limit);
