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
 * A payload says what somebody SET. A title, mode or folder that is not in it, and a title nobody gave (`givenBoardName`), takes its
 * default in a create and is left as it is by an update. The stored record always carries the whole title and mode.
 * A name and a folder say which one they take the place of (`titleWas`, `folderWas`, never stored). One its writer never saw is not replaced
 * (`replacesUnseenName`, `replacesUnseenFolder`), whatever version the change is made over. A create never replaces a name.
 * A create or an update that gives no name and no folder, and says so (`titleWas`), never conflicts: it is made over the board as it is
 * now. An older client says nothing of it and is asked, for the name it sends next could not be told from one that was seen.
 *
 * Accepted in the payload and NOT persisted here: `initialPrompt`,
 * `branchParentId` (the opening prompt and branch lineage have their own routes
 * and are not part of the journal contract) and `viewport` beyond the new board's initial
 * camera — a viewport is the device's own and is never merged.
 */

import { UNNAMED_SESSION, givenBoardName, replacesUnseenFolder, replacesUnseenName } from '@builderforce/creation-canvas-contract';
import { inSavepoint, type Db, type Tx } from '../../../infrastructure/database/connection';
import { isUniqueViolation } from '../../../infrastructure/database/uniqueViolation';
import { normalizeChatMode, type ChatMode } from '../../brain/chatMode';
import { creationSessionQuotaError } from '../../../domain/tenant/creationSessionQuota';
import { appliedExisting, appliedNew, conflict, rejected, sameCanonical } from '../../sync/importers/importOutcomes';
import { defineSyncImporter } from '../../sync/importers/defineSyncImporter';
import type { SyncEntityMappingRow, SyncEventInput, SyncImportContext, BoundedImportOutcome } from '../../sync/syncPorts';
import { newCreationSessionStatements } from '../creationGraphWriter';
import { cleanFolderName, ensureCreationSessionFolder, folderNameOf } from '../sessionFolders';
import { grantReadFor, resolveSessionAccess, type SessionRole } from '../sessionAccess';
import { assertTenantStorageAvailable } from '../../storage/tenantStorageCap';
import { removeAllSessionAgents } from '../../canvas/agents/sessionAgentAssignments';
import { roleReaches, type RecordPlace } from './canvasSyncAccess';
import { canvasWriteFailure } from './canvasSyncOutcome';
import type { CanvasSyncPorts } from './canvasSyncPorts';
import { boundedText, canvasRowId, payloadRecord, type Parsed } from './canvasSyncPayload';
import { DELETE_GUARD, commitBoardEntityEdit, gateBoardRecord, gateReplayedCreate, type BoardRecordTarget } from './syncedImportShared';
import { tombstonePayload } from '../../sync/tombstone';

const SOURCE = 'importSyncedCanvasBoard.ts';

/** What a payload sets; a field it does not set is absent. */
interface BoardFields {
  title?: string;
  /** About the write, not the board: the name `title` takes the place of, null for none; absent from an older client. */
  titleWas?: string | null;
  mode?: ChatMode;
  viewport: { x: number; y: number; zoom: number };
  /** The folder's NAME; null takes the board out of its folder, absent leaves it where it is. */
  folder?: string | null;
  /** What `titleWas` is to the title. */
  folderWas?: string | null;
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
  const { titleWas } = raw;
  if ([raw.title, titleWas ?? undefined].some((name) => name !== undefined && !boundedText(name, 255))) return { ok: false, detail: 'canvas_board_title_invalid' };
  const title = givenBoardName(raw.title);
  const mode = raw.mode === undefined ? undefined : normalizeChatMode(raw.mode);
  if (mode === null) return { ok: false, detail: 'payload_invalid' };
  return {
    ok: true,
    value: {
      viewport: readViewport(raw.viewport),
      ...(title === undefined ? {} : { title }),
      ...(titleWas === undefined ? {} : { titleWas: givenBoardName(titleWas) ?? null }),
      ...(mode === undefined ? {} : { mode }),
      ...(raw.folder === undefined ? {} : { folder: cleanFolderName(raw.folder) }),
      ...(raw.folderWas === undefined ? {} : { folderWas: cleanFolderName(raw.folderWas) }),
    },
  };
}

/** What a board has that nobody set anything on: what a create fills in. */
const DEFAULT_FIELDS: Base = { title: UNNAMED_SESSION, mode: 'chat' };

/** The title and mode a payload is read over: those of the board, or the defaults of a new one. */
interface Base { title: string; mode: string }

/** What the mapping's hash is taken over: the fields this importer persists, nothing device-local. */
function canonical(base: Base, { title, mode, folder }: Omit<BoardFields, 'viewport'> = {}): Base & { folder?: string | null } {
  return { title: title ?? base.title, mode: mode ?? base.mode, ...(folder === undefined ? {} : { folder }) };
}

/** The folder the stored record names, for a write that says nothing about it. */
function storedFolder(record: unknown): { folder?: string | null } {
  const folder = payloadRecord(record)?.folder;
  return typeof folder === 'string' || folder === null ? { folder } : {};
}

/** Whether the board says all of `stored` already. The hash of one with a stored record leaves the folder out (`findMapping`): the record has it. */
function stands(current: SyncEntityMappingRow, stored: ReturnType<typeof canonical>): boolean {
  const record = payloadRecord(current.payload);
  if (!record) return sameCanonical(current, stored);
  return sameCanonical(current, { title: stored.title, mode: stored.mode }) && record.folder === stored.folder;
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
  const stored = canonical(DEFAULT_FIELDS, fields);
  const replay = await gateReplayedCreate(tx, ctx, mapping, placeOf(mapping), stored, (current, session) =>
    createOverBoard(event, ctx, tx, { current, id: session.id, session }, fields));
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
        title: stored.title,
        objects: [],
        authorUserId: userId,
        eventType: 'session.synced',
        eventPayload: { deviceId: ctx.deviceId },
        idempotencyKey: `sync:${event.eventId}`,
        viewport: fields.viewport,
        memberViewport: fields.viewport,
        columns: { mode: stored.mode, ...filed },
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
  return appliedNew(id, 1, ctx.destinationKey, canonical(access.session));
}

/** The board a write is made over: its stored record, its id and its session. */
type HeldBoard = Omit<Extract<BoardRecordTarget, { kind: 'target' }>, 'kind'>;

/** Nobody gave a name or a folder, and the client says so: at most a mode is set. That takes nothing from another writer's change, so nobody is asked. */
const namesNothing = ({ title, titleWas, folder }: BoardFields): boolean => titleWas !== undefined && title === undefined && !folder;

/**
 * A create of a board the server has already: another device, or another window on the same draft, made it first. Null leaves it to the
 * rule of every repeated create. A deleted board is answered as deleted, so the device never takes its work for saved there.
 */
async function createOverBoard(event: SyncEventInput, ctx: SyncImportContext, tx: Tx, held: HeldBoard, fields: BoardFields): Promise<BoundedImportOutcome | null> {
  if (held.current.deletedAt || held.session.status === 'deleted') return rejected('canvas_board_deleted');
  if (!namesNothing(fields)) {
    const stored = canonical(DEFAULT_FIELDS, { ...storedFolder(held.current.payload), ...fields });
    return stands(held.current, stored) ? appliedExisting(held.current, stored) : null;
  }
  // The default mode is what an older client sends where nobody chose one.
  const mode = fields.mode === DEFAULT_FIELDS.mode ? undefined : fields.mode;
  return writeHeader(event, ctx, tx, held, { viewport: fields.viewport, ...(mode === undefined ? {} : { mode }) });
}

async function updateBoard(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
): Promise<BoundedImportOutcome> {
  const parsed = readBoard(event.payload);
  // A mode alone is set on the board as it is now, whatever version the device knew.
  const overNow = parsed.ok && mapping && event.baseVersion !== undefined && event.baseVersion < mapping.serverVersion
    && namesNothing(parsed.value) && parsed.value.folder === undefined;
  const target = await gateBoardRecord(overNow ? { ...event, baseVersion: mapping.serverVersion } : event, ctx, tx, mapping, placeOf(mapping));
  // Access is settled by now. A board has no copy to restore an edit to, as a card has: it is answered as deleted, like a create over it.
  if (target.kind === 'outcome') return target.outcome.detail === 'entity_deleted' ? rejected('canvas_board_deleted') : target.outcome;
  if (!parsed.ok) return rejected(parsed.detail);
  if (target.session.status !== 'deleted' && await replacesUnseen(tx, target.session, parsed.value)) return conflict(target.current, 'base_version_conflict');
  return writeHeader(event, ctx, tx, target, parsed.value);
}

/** Whether the change would replace a name or a folder its writer never saw. The folder is looked up only for a change of it that can say. */
async function replacesUnseen(tx: Tx, session: HeldBoard['session'], fields: BoardFields): Promise<boolean> {
  if (replacesUnseenName(session.title, fields)) return true;
  return !!session.folderId && fields.folder !== undefined && fields.folderWas !== undefined
    && replacesUnseenFolder(await folderNameOf(tx as unknown as Db, session), fields);
}

/**
 * Write what `fields` sets over the board. A write that changes nothing is accepted as the board stands, and makes no version. One from an
 * older client (no `titleWas`) that says something of the folder always makes one: that client has numbered its next write on it.
 */
async function writeHeader(event: SyncEventInput, ctx: SyncImportContext, tx: Tx, held: HeldBoard, fields: BoardFields): Promise<BoundedImportOutcome> {
  const { current, id, session } = held;
  const { title, mode, folder } = fields;
  const stored = canonical(session, { ...storedFolder(current.payload), ...fields });
  const countsOnVersion = fields.titleWas === undefined && folder !== undefined;
  if (!countsOnVersion && stands(current, stored)) return appliedExisting(current, stored);
  if (session.status === 'deleted') return rejected('canvas_board_deleted');
  const filed = await folderColumn(tx as unknown as Db, ctx, session, folder);
  const set = { ...(title === undefined ? {} : { title }), ...(mode === undefined ? {} : { mode }) };
  return commitBoardEntityEdit(
    tx,
    ctx,
    event,
    { id, tenantId: session.tenantId },
    {
      eventType: 'session.updated',
      eventPayload: { fields: [...Object.keys(set), ...('folderId' in filed ? ['folder'] : [])] },
      sessionSet: { ...set, ...filed },
      content: () => [],
    },
    { serverId: id, stored, mapping: current },
    { source: SOURCE, operation: 'writeHeader' },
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
