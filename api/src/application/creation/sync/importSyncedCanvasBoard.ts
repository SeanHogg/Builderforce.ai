/**
 * Import one canvas BOARD (the `creation_sessions` row) from a device's journal.
 *
 * Writes the board and the owner's seat on it, through the canvas context's own
 * statements (`newCreationSessionStatements`, `applyBoardEdit`) — the same ones `POST
 * /claim` and `PATCH /:id` run — never raw SQL of its own. The push transaction calling
 * this owns the mapping, projection, change row and receipt.
 *
 * - create: the client's board uuid IS the server row id (never re-keyed). The workspace's
 *   plan cap (`creationSessionQuota`, the one `/claim` reads) refuses a board over the
 *   limit with its plan code, a HOLD — an upgrade lets the same event through. An id that
 *   is already a board the caller may edit is adopted, not duplicated; one they only view is
 *   refused, and one that is not theirs is refused without saying whose it is.
 * - update (`title`, `mode`, `folder` by name, found or created): editor or above. delete: owner only, a soft delete exactly
 *   like `DELETE /:id` (status `deleted`, recoverable).
 *
 * Accepted in the payload and NOT persisted here: `initialPrompt`,
 * `branchParentId` (the opening prompt and branch lineage have their own routes
 * and are not part of the journal contract) and `viewport` beyond the new board's initial
 * camera — a viewport is the device's own and is never merged.
 */

import { inSavepoint, type Db, type Tx } from '../../../infrastructure/database/connection';
import { isUniqueViolation } from '../../../infrastructure/database/uniqueViolation';
import { normalizeChatMode, type ChatMode } from '../../brain/chatMode';
import { creationSessionQuotaError } from '../../../domain/tenant/creationSessionQuota';
import { appliedExisting, appliedNew, rejected, sameCanonical } from '../../sync/importers/importOutcomes';
import { defineSyncImporter } from '../../sync/importers/defineSyncImporter';
import type { SyncEntityMappingRow, SyncEventInput, SyncImportContext, BoundedImportOutcome } from '../../sync/syncPorts';
import { newCreationSessionStatements } from '../creationGraphWriter';
import { cleanFolderName, ensureCreationSessionFolder } from '../sessionFolders';
import { grantReadFor, resolveSessionAccess, type SessionRole } from '../sessionAccess';
import { assertTenantStorageAvailable } from '../../storage/tenantStorageCap';
import { removeAllSessionAgents } from '../../canvas/agents/sessionAgentAssignments';
import { roleReaches, type RecordPlace } from './canvasSyncAccess';
import { canvasWriteFailure } from './canvasSyncOutcome';
import type { CanvasSyncPorts } from './canvasSyncPorts';
import { boundedText, canvasRowId, payloadRecord, type Parsed } from './canvasSyncPayload';
import { DELETE_GUARD, commitBoardEntityEdit, gateBoardRecord, gateReplayedCreate } from './syncedImportShared';
import { tombstonePayload } from '../../sync/tombstone';

const SOURCE = 'importSyncedCanvasBoard.ts';

interface BoardFields {
  title: string;
  mode: ChatMode;
  viewport: { x: number; y: number; zoom: number };
  /** The folder's NAME; null takes the board out of its folder, absent leaves it where it is. */
  folder?: string | null;
}

const DEFAULT_VIEWPORT = { x: 0, y: 0, zoom: 1 };

function readViewport(raw: unknown): BoardFields['viewport'] {
  const v = payloadRecord(raw);
  const { x, y, zoom } = (v ?? {}) as Record<string, unknown>;
  return typeof x === 'number' && typeof y === 'number' && typeof zoom === 'number'
    && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(zoom) && zoom > 0
    ? { x, y, zoom }
    : DEFAULT_VIEWPORT;
}

function readBoard(payload: unknown): Parsed<BoardFields> {
  const raw = payloadRecord(payload);
  if (!raw) return { ok: false, detail: 'payload_invalid' };
  const title = boundedText(raw.title, 255);
  if (!title) return { ok: false, detail: 'canvas_board_title_invalid' };
  const mode = raw.mode === undefined ? 'chat' : normalizeChatMode(raw.mode);
  if (!mode) return { ok: false, detail: 'payload_invalid' };
  const folder = raw.folder === undefined ? {} : { folder: cleanFolderName(raw.folder) };
  return { ok: true, value: { title, mode, viewport: readViewport(raw.viewport), ...folder } };
}

/** What the mapping's hash is taken over: the fields this importer persists, nothing device-local. */
function canonical(fields: Pick<BoardFields, 'title' | 'mode' | 'folder'>): { title: string; mode: string; folder?: string | null } {
  return { title: fields.title, mode: fields.mode, ...(fields.folder === undefined ? {} : { folder: fields.folder }) };
}

/** The `folderId` column a folder name stands for; nothing when the payload names none, or the caller has no segment. */
async function folderColumn(
  db: Db,
  ctx: SyncImportContext,
  { tenantId, segmentId }: { tenantId: number; segmentId?: string | null },
  name: string | null | undefined,
): Promise<{ folderId?: string | null }> {
  if (name === undefined) return {};
  if (name === null) return { folderId: null };
  if (!segmentId) return {};
  const { folder } = await ensureCreationSessionFolder(db, { tenantId, segmentId, userId: ctx.auth.userId, name });
  return { folderId: folder.id };
}

/** A board record is its own board: the mapped id IS the board, and the payload names none. */
const placeOf = (mapping: SyncEntityMappingRow | null, minimum: SessionRole = 'editor'): RecordPlace =>
  ({ boardId: canvasRowId(mapping?.serverId), named: null, minimum });

async function createBoard(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
  ports: CanvasSyncPorts,
): Promise<BoundedImportOutcome> {
  const id = canvasRowId(event.clientEntityId);
  if (!id) return rejected('canvas_board_id_invalid');
  const parsed = readBoard(event.payload);
  if (!parsed.ok) return rejected(parsed.detail);
  const fields = parsed.value;
  const stored = canonical(fields);
  const replay = await gateReplayedCreate(tx, ctx, mapping, placeOf(mapping), stored);
  if (replay) return replay;
  const db = tx as unknown as Db;
  const { tenantId, userId, segmentId } = ctx.auth;
  const adopted = await adoptExistingBoard(db, ctx, id);
  if (adopted) return adopted;
  if (!segmentId) return rejected('canvas_segment_unavailable');
  const quota = await ports.sessionQuota(db, tenantId, userId);
  if (!quota.allowed) return rejected(creationSessionQuotaError(quota).code);
  try {
    await inSavepoint(tx, async (savepoint) => {
      const filed = await folderColumn(savepoint as unknown as Db, ctx, { tenantId, segmentId }, fields.folder);
      const writes = newCreationSessionStatements(savepoint as unknown as Db, {
        sessionId: id,
        tenantId,
        segmentId,
        title: fields.title,
        objects: [],
        authorUserId: userId,
        eventType: 'session.synced',
        eventPayload: { deviceId: ctx.deviceId },
        idempotencyKey: `sync:${event.eventId}`,
        viewport: fields.viewport,
        memberViewport: fields.viewport,
        columns: { mode: fields.mode, ...filed },
      });
      for (const write of writes) await (write.statement as PromiseLike<unknown>);
      // The storage cap `POST /creation-sessions` meets. Last, inside the savepoint, as in `applyBoardEdit`: a refusal rolls the board back.
      await assertTenantStorageAvailable(savepoint as unknown as Db, tenantId);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      // Lost a race to the same id: a board the caller is on is answered as one; otherwise it is not theirs.
      return await adoptExistingBoard(db, ctx, id) ?? rejected('canvas_board_id_conflict');
    }
    return canvasWriteFailure(error, SOURCE, 'createBoard');
  }
  return appliedNew(id, 1, ctx.destinationKey, stored);
}

/**
 * A board that already exists under this id (created through the HTTP routes before the device
 * synced it), adopted into the push's destination; null when the caller sees none. Adopting needs an
 * editor. A board of another tenant, or one the caller is not on, is invisible here and stays a conflict.
 * A deleted board gets no live record: it is answered as deleted, as an update of it is.
 */
async function adoptExistingBoard(db: Db, ctx: SyncImportContext, id: string): Promise<BoundedImportOutcome | null> {
  const access = await resolveSessionAccess(db, id, ctx.auth.tenantId, ctx.auth.userId, undefined, grantReadFor('editor'));
  if (!access) return null;
  if (!roleReaches(access.role, 'editor')) return rejected('canvas_board_forbidden');
  if (access.session.status === 'deleted') return rejected('canvas_board_deleted');
  return appliedNew(id, 1, ctx.destinationKey, canonical({ title: access.session.title, mode: access.session.mode as ChatMode }));
}

async function updateBoard(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
): Promise<BoundedImportOutcome> {
  const target = await gateBoardRecord(event, ctx, tx, mapping, placeOf(mapping));
  if (target.kind === 'outcome') return target.outcome;
  const { current, id, session } = target;
  const parsed = readBoard(event.payload);
  if (!parsed.ok) return rejected(parsed.detail);
  const stored = canonical(parsed.value);
  if (sameCanonical(current, stored)) return appliedExisting(current, stored);
  if (session.status === 'deleted') return rejected('canvas_board_deleted');
  const filed = await folderColumn(tx as unknown as Db, ctx, session, parsed.value.folder);
  return commitBoardEntityEdit(
    tx,
    ctx,
    event,
    { id, tenantId: session.tenantId },
    {
      eventType: 'session.updated',
      eventPayload: { fields: ['title', 'mode', ...('folderId' in filed ? ['folder'] : [])] },
      sessionSet: { title: parsed.value.title, mode: parsed.value.mode, ...filed },
      content: () => [],
    },
    { serverId: id, stored, mapping: current },
    { source: SOURCE, operation: 'updateBoard' },
    null,
  );
}

async function deleteBoard(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
): Promise<BoundedImportOutcome> {
  const tombstone = tombstonePayload(event.entityType, mapping?.payload);
  const target = await gateBoardRecord(event, ctx, tx, mapping, placeOf(mapping, 'owner'), tombstone);
  if (target.kind === 'outcome') return target.outcome;
  const { current, id, session } = target;
  if (session.status === 'deleted') return appliedNew(current.serverId, current.serverVersion + 1, ctx.destinationKey, tombstone);
  const now = ctx.now;
  return commitBoardEntityEdit(
    tx,
    ctx,
    event,
    { id, tenantId: session.tenantId },
    {
      eventType: 'session.deleted',
      eventPayload: { retention: true },
      sessionSet: { status: 'deleted', archivedAt: now },
      // Its agents go with it, in the same transaction, exactly as `DELETE /:id` removes them.
      content: (db) => [removeAllSessionAgents(db, session.tenantId, id)],
      guard: DELETE_GUARD,
    },
    { serverId: id, stored: tombstone, mapping: current },
    { source: SOURCE, operation: 'deleteBoard' },
    null,
  );
}

/** Apply one already-validated board mutation inside the push's unit of work. */
export const importSyncedCanvasBoard = defineSyncImporter<[CanvasSyncPorts]>('canvas-board', {
  create: ({ event, ctx, tx }, mapping, ports) => createBoard(event, ctx, tx, mapping, ports),
  update: ({ event, ctx, tx }, mapping) => updateBoard(event, ctx, tx, mapping),
  remove: ({ event, ctx, tx }, mapping) => deleteBoard(event, ctx, tx, mapping),
});
