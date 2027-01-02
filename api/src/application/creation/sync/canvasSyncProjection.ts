/**
 * Server-originated Canvas changes in the sync PULL projection (WC-G009).
 *
 * A device's own edits reach `sync_records` / `sync_changes` through the push importers. Edits that
 * come from anywhere else — the board's HTTP routes, another member, an agent's commands, a template
 * apply, a server-side merge — wrote only the Canvas tables, so a pull never carried them. This
 * projects a board's committed rows into the same records, in the same payload shape the importers
 * store; Studio's `BoardReconcileSource` reads them by board-scoped pull, which runs this reconciler
 * on demand for the boards it names (`handleSyncPull`), so no board depends on a backfill.
 *
 * It is a RECONCILER, not a per-write hook: it reads the board's current rows, compares each with
 * the projected record's payload hash, and writes only what differs (a new record, a changed one, a
 * tombstone for a row that is gone). That one function is also the backfill, and it makes a push
 * (which already projected the row) a no-op rather than a double write.
 *
 * - `canvas-media` is pushed only from devices (the bytes live on the device), so it is not projected.
 * - `canvas-timeline` IS projected, keyed by `canvasTimelineRecordId(boardId, clientMessageId)` — the
 *   id the device gives the same message — so a pushed message and its projection are one record. The
 *   transcript is append-only: a message already in `sync_records` is never rewritten (a device-pushed
 *   one keeps its canonical payload) and a message is never tombstoned.
 * - `canvas-board` carries the server-owned `canvasRevision` (the push importer ignores it), so a
 *   board-scoped pull tells the device which revision its snapshot is. A change of that revision ALONE refreshes the
 *   record at its current version (`isRevisionOnlyBoardChange`): the version is what a header edit is checked against.
 * - Read access is NOT decided here: pull filters every Canvas record by board membership
 *   (`SyncPullRepository`), so a record projected for a board is invisible to people who are not on it.
 * - Every board-set read is batched: ONE query each for the boards, objects, edges, transcript and
 *   projected records of the whole set (`planBoardSetProjection`), never a query per board.
 */

import { and, eq, getTableName, inArray, or, sql } from 'drizzle-orm';
import { destinationKey, isLocalId, type EntityDestination } from '@builderforce/local-first';
import type { Db } from '../../../infrastructure/database/connection';
import { inTransaction } from '../../../infrastructure/database/connection';
import { bulkUpdateByIdCount, type SqlExecutor } from '../../../infrastructure/database/bulkUpdate';
import {
  creationSessionConnections,
  creationSessionFolders,
  creationSessionObjects,
  creationSessionTimeline,
  creationSessions,
} from '../../../infrastructure/database/schema';
import { syncChanges, syncRecords } from '../../../infrastructure/database/schema/sync';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { hashSyncPayload } from '../../../domain/sync/syncProtocol';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import {
  desiredBoardRecords,
  planCanvasProjection,
  provenanceOf,
  SERVER_CANVAS_DEVICE_ID,
  withoutReorderOnlyUpdates,
  type CanvasProjectionChange,
  type ProjectedCanvasRecord,
  type ProjectedCanvasType,
  type SessionRow,
} from './canvasProjectionPlan';

/** The Canvas record contract's schema version (the one the importers and the device write). */
export const CANVAS_PROJECTION_SCHEMA_VERSION = 1;

const BOARD_CHILD_TYPES: readonly ProjectedCanvasType[] = ['canvas-object', 'canvas-edge', 'canvas-timeline'];

export interface CanvasProjectionScope {
  tenantId: number;
  /** The workspace destination the device's Canvas records are written under (`{ kind: 'bound', tenantId }`). */
  destination: Extract<EntityDestination, { kind: 'bound' }>;
}

export function canvasProjectionScope(tenantId: number): CanvasProjectionScope {
  return { tenantId, destination: { kind: 'bound', tenantId: String(tenantId) } };
}

/** The board columns a projection reads (the backfill and the reconciler select the same ones). */
export const PROJECTED_SESSION_COLUMNS = {
  id: creationSessions.id,
  title: creationSessions.title,
  mode: creationSessions.mode,
  status: creationSessions.status,
  updatedAt: creationSessions.updatedAt,
  canvasRevision: creationSessions.canvasRevision,
  folder: sql<string | null>`(SELECT ${creationSessionFolders.name} FROM ${creationSessionFolders}
    WHERE ${creationSessionFolders.id} = ${creationSessions.folderId} AND ${creationSessionFolders.tenantId} = ${creationSessions.tenantId})`,
  branchParentId: creationSessions.branchParentSessionId,
};

/**
 * Every revision-only board refresh as ONE set-based UPDATE. A board whose only change is its server-owned revision keeps
 * its version (`isRevisionOnlyBoardChange`): its payload is refreshed in place, guarded per row on the tenant, type, id and
 * that version, so a concurrent real change is never overwritten, and on the stored revision, so of two reconciles racing
 * at one version the older revision never overwrites the newer one. No change row. Returns how many records it refreshed.
 */
async function refreshBoardRevisions(
  tx: SqlExecutor,
  tenantId: number,
  refreshes: readonly CanvasProjectionChange[],
  now: Date,
): Promise<number> {
  return bulkUpdateByIdCount(tx, {
    table: getTableName(syncRecords),
    idColumn: { name: syncRecords.clientEntityId.name, sqlType: 'uuid' },
    columns: [
      { name: syncRecords.payload.name, sqlType: 'jsonb' },
      { name: syncRecords.payloadHash.name, sqlType: 'varchar' },
      { name: syncRecords.updatedAt.name, sqlType: 'timestamp' },
    ],
    guards: [
      { name: syncRecords.entityType.name, sqlType: 'varchar' },
      { name: syncRecords.version.name, sqlType: 'integer' },
    ],
    rows: refreshes.map((change) => ({
      id: change.clientEntityId,
      set: {
        [syncRecords.payload.name]: JSON.stringify(change.payload),
        [syncRecords.payloadHash.name]: hashSyncPayload(change.payload),
        [syncRecords.updatedAt.name]: now,
      },
      guard: { [syncRecords.entityType.name]: change.entityType, [syncRecords.version.name]: change.version },
    })),
    where: sql`t.tenant_id = ${tenantId}
      AND coalesce((t.payload ->> 'canvasRevision')::bigint, 0) <= coalesce((v.payload ->> 'canvasRevision')::bigint, 0)`,
  });
}

/**
 * At most three set-based statements for any number of changes — never one write per row: ONE version-guarded UPDATE
 * for every revision-only board refresh (`refreshBoardRevisions`), then two multi-row inserts (records, then change rows)
 * for the versioned changes.
 */
export async function writeCanvasProjection(
  db: Db,
  scope: CanvasProjectionScope,
  changes: readonly CanvasProjectionChange[],
  now: Date,
): Promise<number> {
  if (changes.length === 0) return 0;
  const key = destinationKey(scope.destination);
  const refreshes = changes.filter((change) => change.revisionOnly);
  const versioned = changes.filter((change) => !change.revisionOnly);
  return inTransaction(db, async (tx) => {
    const refreshed = await refreshBoardRevisions(tx, scope.tenantId, refreshes, now);
    if (versioned.length === 0) return refreshed;
    const applied = await tx.insert(syncRecords).values(versioned.map((change) => ({
      tenantId: scope.tenantId,
      entityType: change.entityType,
      clientEntityId: change.clientEntityId,
      serverId: change.clientEntityId,
      schemaVersion: CANVAS_PROJECTION_SCHEMA_VERSION,
      version: change.version,
      destinationKey: key,
      occurredAt: change.occurredAt,
      receivedAt: now,
      updatedAt: now,
      deletedAt: change.deleted ? now : null,
      payload: change.payload,
      provenance: provenanceOf(change) as unknown as Record<string, unknown>,
      payloadHash: hashSyncPayload(change.payload),
    }))).onConflictDoUpdate({
      target: [syncRecords.tenantId, syncRecords.entityType, syncRecords.clientEntityId],
      setWhere: sql`${syncRecords.version} < excluded.version`,
      set: {
        version: sql`excluded.version`,
        occurredAt: sql`excluded.occurred_at`,
        updatedAt: sql`excluded.updated_at`,
        deletedAt: sql`excluded.deleted_at`,
        payload: sql`excluded.payload`,
        payloadHash: sql`excluded.payload_hash`,
        provenance: sql`excluded.provenance`,
      },
    }).returning({ entityType: syncRecords.entityType, clientEntityId: syncRecords.clientEntityId });
    if (!applied.length) return refreshed;
    const written = new Set(applied.map(({ entityType, clientEntityId }) => `${entityType}:${clientEntityId}`));
    await tx.insert(syncChanges).values(versioned.filter(({ entityType, clientEntityId }) => written.has(`${entityType}:${clientEntityId}`)).map((change) => ({
      tenantId: scope.tenantId,
      entityType: change.entityType,
      clientEntityId: change.clientEntityId,
      serverId: change.clientEntityId,
      operation: change.operation,
      version: change.version,
      destinationKey: key,
      record: {
        id: change.clientEntityId,
        entityType: change.entityType,
        schemaVersion: CANVAS_PROJECTION_SCHEMA_VERSION,
        version: change.version,
        destination: scope.destination,
        occurredAt: change.occurredAt.toISOString(),
        updatedAt: now.toISOString(),
        payload: change.payload,
        provenance: provenanceOf(change),
        ...(change.deleted ? { deletedAt: now.toISOString() } : {}),
      } as Record<string, unknown>,
      occurredAt: change.occurredAt,
      deviceId: SERVER_CANVAS_DEVICE_ID,
      // Unique per (record, version): a retried reconcile that finds the row already at this version writes nothing.
      eventId: crypto.randomUUID(),
    })));
    return refreshed + applied.length;
  });
}

/** The projected records of these boards, by one query: the boards themselves, and their objects, edges and transcript by `payload.boardId`. */
export async function projectedRecordsOf(db: Db, tenantId: number, boardIds: readonly string[]): Promise<ProjectedCanvasRecord[]> {
  if (boardIds.length === 0) return [];
  const rows = await db.select({
    entityType: syncRecords.entityType,
    clientEntityId: syncRecords.clientEntityId,
    version: syncRecords.version,
    destinationKey: syncRecords.destinationKey,
    payloadHash: syncRecords.payloadHash,
    payload: syncRecords.payload,
    deletedAt: syncRecords.deletedAt,
  }).from(syncRecords).where(scopedToTenant(
    syncRecords,
    tenantId,
    or(
      and(eq(syncRecords.entityType, 'canvas-board'), inArray(syncRecords.clientEntityId, [...boardIds])),
      and(inArray(syncRecords.entityType, [...BOARD_CHILD_TYPES]), inArray(sql<string>`${syncRecords.payload} ->> 'boardId'`, [...boardIds])),
    ),
  ));
  return rows;
}

/**
 * Pure: the boards one successful board write may have touched — the first UUID in the request path
 * (`/:id`, `/:id/graph`, …) and the id a creating route answers with (`id`, `sessionId`, `session.id`),
 * and the second board of a merge (`mergedSessionId`), which goes to the archive or comes back from it.
 * A guess that is not a board of the tenant reconciles to nothing, so over-naming is harmless.
 */
export function touchedBoardIds(path: string, responseBody: unknown): string[] {
  const ids = new Set<string>();
  const fromPath = path.split('/').find(isLocalId);
  if (fromPath) ids.add(fromPath.toLowerCase());
  const body = responseBody && typeof responseBody === 'object' ? responseBody as Record<string, unknown> : {};
  const nested = body.session && typeof body.session === 'object' ? (body.session as Record<string, unknown>).id : undefined;
  for (const candidate of [body.id, body.sessionId, nested, body.mergedSessionId]) {
    if (isLocalId(candidate)) ids.add(candidate.toLowerCase());
  }
  return [...ids];
}

/**
 * The writes that bring a SET of boards' projection in line with their rows: one query each for the
 * objects, edges, transcript and already-projected records of the whole set — never one per board.
 */
export async function planBoardSetProjection(
  db: Db,
  scope: CanvasProjectionScope,
  boards: readonly SessionRow[],
  now: Date,
): Promise<CanvasProjectionChange[]> {
  if (boards.length === 0) return [];
  const ids = boards.map((board) => board.id);
  const [objects, edges, timeline, existing] = await Promise.all([
    db.select().from(creationSessionObjects).where(inArray(creationSessionObjects.sessionId, ids)),
    db.select().from(creationSessionConnections).where(inArray(creationSessionConnections.sessionId, ids)),
    db.select({
      id: creationSessionTimeline.id,
      sessionId: creationSessionTimeline.sessionId,
      clientMessageId: creationSessionTimeline.clientMessageId,
      messageRole: creationSessionTimeline.messageRole,
      body: creationSessionTimeline.body,
      metadata: creationSessionTimeline.metadata,
      createdAt: creationSessionTimeline.createdAt,
    }).from(creationSessionTimeline).where(inArray(creationSessionTimeline.sessionId, ids)),
    projectedRecordsOf(db, scope.tenantId, ids),
  ]);
  const objectsOf = groupBySession(objects);
  const edgesOf = groupBySession(edges);
  const timelineOf = groupBySession(timeline);
  const desired = boards.flatMap((board) => desiredBoardRecords(
    board,
    objectsOf.get(board.id) ?? [],
    edgesOf.get(board.id) ?? [],
    timelineOf.get(board.id) ?? [],
  ));
  return withoutReorderOnlyUpdates(planCanvasProjection(desired, existing, destinationKey(scope.destination), now), existing);
}

function groupBySession<R extends { sessionId: string }>(rows: readonly R[]): Map<string, R[]> {
  const grouped = new Map<string, R[]>();
  for (const row of rows) {
    const list = grouped.get(row.sessionId);
    if (list) list.push(row);
    else grouped.set(row.sessionId, [row]);
  }
  return grouped;
}

/** Reconcile these boards (one batched read and one write for the set); a failure is reported, never thrown (the next write or pull reconciles it). */
export async function reconcileCanvasBoards(db: Db, scope: CanvasProjectionScope, boardIds: readonly string[]): Promise<void> {
  if (boardIds.length === 0) return;
  try {
    await reconcileCanvasBoardSetProjection(db, scope, boardIds);
  } catch (error) {
    reportCaughtError(error, {
      source: 'application/creation/sync/canvasSyncProjection.ts',
      operation: 'reconcileCanvasBoardSetProjection',
      context: { tenantId: scope.tenantId, boardIds: [...boardIds] },
    });
  }
}

/**
 * Bring a set of boards' projection in line with their rows. Returns how many records it wrote. A
 * board that is not this tenant's (or does not exist) writes nothing. Idempotent: a second run with
 * no row changed plans nothing, so the route hook and an on-demand pull may both run it.
 */
export async function reconcileCanvasBoardSetProjection(
  db: Db,
  scope: CanvasProjectionScope,
  boardIds: readonly string[],
  now: Date = new Date(),
): Promise<number> {
  const ids = [...new Set(boardIds)];
  if (ids.length === 0) return 0;
  const sessions = await db
    .select(PROJECTED_SESSION_COLUMNS)
    .from(creationSessions)
    .where(and(inArray(creationSessions.id, ids), eq(creationSessions.tenantId, scope.tenantId)));
  const changes = await planBoardSetProjection(db, scope, sessions, now);
  return writeCanvasProjection(db, scope, changes, now);
}

/** Bring ONE board's projection in line with its rows (`reconcileCanvasBoardSetProjection` of one). */
export function reconcileCanvasBoardProjection(db: Db, scope: CanvasProjectionScope, boardId: string, now: Date = new Date()): Promise<number> {
  return reconcileCanvasBoardSetProjection(db, scope, [boardId], now);
}
