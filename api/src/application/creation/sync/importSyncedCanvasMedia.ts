/**
 * Import one canvas MEDIA manifest from a device's journal.
 *
 * The record is a manifest, never the bytes: `{ boardId, objectId?, mimeType, bytes, sha256,
 * name, status, storageKey? }`. Media is added to a BOARD, so most manifests name no object; the kept
 * manifest then says `objectId: null`, and its MIME type without parameters. Bytes live in the device's blob store and, once uploaded,
 * in the private upload store (`storageKey`); there is no media table, so this writes no
 * domain row. The push transaction persists the mapping and the sync projection (which is
 * what other devices pull), exactly as for a history-only record — what this adds is the
 * canvas context's decision: the manifest is well-formed, and the caller may write the
 * board it names (editor or above, the gate every board write passes).
 *
 * A manifest that says `uploaded` must name its `storageKey`; one that does not is invalid.
 * There is no row to look a manifest's board up from, so an update or delete is judged on the
 * board the STORED manifest names; a payload naming another is refused.
 *
 * The payload may hold the manifest's own fields and nothing else, within a size bound. A create
 * and a changed manifest meet the workspace's storage cap, as every other canvas write does; a
 * delete does not, so a capped workspace can make room.
 */

import { bareMimeType } from '@builderforce/asset-limits';
import type { Db, Tx } from '../../../infrastructure/database/connection';
import { appliedExisting, appliedNew, rejected, sameCanonical } from '../../sync/importers/importOutcomes';
import { defineSyncImporter } from '../../sync/importers/defineSyncImporter';
import type { SyncEntityMappingRow, SyncEventInput, SyncImportContext, BoundedImportOutcome } from '../../sync/syncPorts';
import { tombstonePayload } from '../../sync/tombstone';
import { assertTenantStorageAvailable } from '../../storage/tenantStorageCap';
import { resolveBoardForSync } from './canvasSyncAccess';
import { canvasWriteFailure } from './canvasSyncOutcome';
import { boundedText, canvasRowId, payloadRecord, readBoardId, type Parsed } from './canvasSyncPayload';
import { gateBoardRecord, gateReplayedCreate, placeOfRecord } from './syncedImportShared';

const SOURCE = 'importSyncedCanvasMedia.ts';
const INVALID = 'canvas_media_invalid';
/** Room for every field at its own bound, escaped. */
const MAX_MANIFEST_JSON_CHARS = 8_192;
/** What a manifest may hold. The last two are a device's own upload bookkeeping: accepted, never kept. */
const MANIFEST_FIELDS: ReadonlySet<string> = new Set([
  'boardId', 'objectId', 'mimeType', 'bytes', 'sha256', 'name', 'status', 'storageKey', 'attempts', 'nextAttemptAt',
]);
/** The largest single file the product accepts (a video); the upload endpoint's own limit is the tighter one. */
const MAX_MEDIA_BYTES = 200 * 1024 * 1024;
const MEDIA_STATUSES = ['local', 'uploading', 'uploaded', 'failed'] as const;
type MediaStatus = (typeof MEDIA_STATUSES)[number];
const MIME_TYPE_RE = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/i;
const SHA256_RE = /^[0-9a-f]{64}$/i;

interface MediaManifest {
  boardId: string;
  /** The object the media was added for; null when the device named none. */
  objectId: string | null;
  mimeType: string;
  bytes: number;
  sha256: string;
  name: string;
  status: MediaStatus;
  storageKey: string | null;
}

function isStatus(value: unknown): value is MediaStatus {
  return typeof value === 'string' && (MEDIA_STATUSES as readonly string[]).includes(value);
}

function readManifest(payload: unknown): Parsed<MediaManifest> {
  const raw = payloadRecord(payload);
  if (!raw) return { ok: false, detail: 'payload_invalid' };
  if (!Object.keys(raw).every((field) => MANIFEST_FIELDS.has(field)) || JSON.stringify(raw).length > MAX_MANIFEST_JSON_CHARS) {
    return { ok: false, detail: INVALID };
  }
  const board = readBoardId(raw, INVALID);
  const objectId = canvasRowId(raw.objectId);
  if (!objectId && raw.objectId !== undefined && raw.objectId !== null) return { ok: false, detail: INVALID };
  const mimeType = typeof raw.mimeType === 'string' ? bareMimeType(raw.mimeType) : '';
  const name = boundedText(raw.name, 255);
  if (!board.ok || !MIME_TYPE_RE.test(mimeType) || !name) return { ok: false, detail: INVALID };
  if (typeof raw.bytes !== 'number' || !Number.isSafeInteger(raw.bytes) || raw.bytes < 0 || raw.bytes > MAX_MEDIA_BYTES) {
    return { ok: false, detail: INVALID };
  }
  if (typeof raw.sha256 !== 'string' || !SHA256_RE.test(raw.sha256)) return { ok: false, detail: INVALID };
  if (!isStatus(raw.status)) return { ok: false, detail: INVALID };
  const storageKey = raw.storageKey === undefined || raw.storageKey === null ? null : boundedText(raw.storageKey, 512);
  if (raw.storageKey !== undefined && raw.storageKey !== null && (!storageKey || storageKey.includes('..'))) {
    return { ok: false, detail: INVALID };
  }
  if (raw.status === 'uploaded' && !storageKey) return { ok: false, detail: INVALID };
  return {
    ok: true,
    value: {
      boardId: board.value,
      objectId,
      mimeType,
      bytes: raw.bytes,
      sha256: raw.sha256.toLowerCase(),
      name,
      status: raw.status,
      storageKey,
    },
  };
}

/** The storage cap `POST /creation-sessions` meets, as an outcome: null when there is room, else a hold with the cap's code. */
async function storageRefusal(tx: Tx, tenantId: number, operation: string): Promise<BoundedImportOutcome | null> {
  try {
    await assertTenantStorageAvailable(tx as unknown as Db, tenantId);
    return null;
  } catch (error) {
    return canvasWriteFailure(error, SOURCE, operation);
  }
}

async function createMedia(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
): Promise<BoundedImportOutcome> {
  const id = canvasRowId(event.clientEntityId);
  if (!id) return rejected(INVALID);
  const parsed = readManifest(event.payload);
  if (!parsed.ok) return rejected(parsed.detail);
  const replay = await gateReplayedCreate(tx, ctx, mapping, placeOfRecord(event, mapping), parsed.value);
  if (replay) return replay;
  const board = await resolveBoardForSync(tx, ctx, parsed.value.boardId, { minimum: 'editor' });
  if (board.kind === 'outcome') return board.outcome;
  return await storageRefusal(tx, board.access.session.tenantId, 'createMedia') ?? appliedNew(id, 1, ctx.destinationKey, parsed.value);
}

async function updateMedia(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
): Promise<BoundedImportOutcome> {
  const target = await gateBoardRecord(event, ctx, tx, mapping, placeOfRecord(event, mapping));
  if (target.kind === 'outcome') return target.outcome;
  const { current, session } = target;
  const parsed = readManifest(event.payload);
  if (!parsed.ok) return rejected(parsed.detail);
  if (sameCanonical(current, parsed.value)) return appliedExisting(current, parsed.value);
  if (session.status === 'deleted') return rejected('canvas_board_deleted');
  return await storageRefusal(tx, session.tenantId, 'updateMedia')
    ?? appliedNew(current.serverId, current.serverVersion + 1, ctx.destinationKey, parsed.value);
}

async function deleteMedia(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
): Promise<BoundedImportOutcome> {
  const tombstone = tombstonePayload(event.entityType, mapping?.payload);
  const target = await gateBoardRecord(event, ctx, tx, mapping, placeOfRecord(event, mapping), tombstone);
  if (target.kind === 'outcome') return target.outcome;
  const { current } = target;
  return appliedNew(current.serverId, current.serverVersion + 1, ctx.destinationKey, tombstone);
}

/** Accept one already-validated media manifest mutation inside the push's unit of work. */
export const importSyncedCanvasMedia = defineSyncImporter('canvas-media', {
  create: ({ event, ctx, tx }, mapping) => createMedia(event, ctx, tx, mapping),
  update: ({ event, ctx, tx }, mapping) => updateMedia(event, ctx, tx, mapping),
  remove: ({ event, ctx, tx }, mapping) => deleteMedia(event, ctx, tx, mapping),
});
