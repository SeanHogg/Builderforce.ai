/**
 * The PURE half of the Canvas sync projection: which records a board's rows should project to, how
 * they differ from what `sync_records` holds, and who a projected record is attributed to. No database
 * access lives here; `canvasSyncProjection` reads and writes the rows and imports this, never the reverse.
 *
 * The mappers produce exactly the canonical payloads the push importers store (importSyncedCanvas*),
 * so a record a device pushed and one projected from the same row hash identically.
 */

import { canonicalJson, canvasTimelineRecordId } from '@builderforce/local-first';
import type {
  creationSessionConnections,
  creationSessionObjects,
  creationSessionTimeline,
  creationSessions,
} from '../../../infrastructure/database/schema';
import { CLIENT_REPORTED_EVIDENCE } from '../../../domain/sync/occurredAtGate';
import { hashSyncPayload } from '../../../domain/sync/syncProtocol';
import { tombstonePayload } from '../../sync/tombstone';
import { isMergedMessageId } from '../mergedMessageId';

/** The device id a server-originated Canvas record is attributed to (no client pushed it). */
export const SERVER_CANVAS_DEVICE_ID = 'server-canvas';

/** The actor a record with no named author carries; the device's `authorOf` reads it as "nobody". */
export const PLATFORM_ACTOR = 'platform';

export type ProjectedCanvasType = 'canvas-board' | 'canvas-object' | 'canvas-edge' | 'canvas-timeline';
/** The append-only type: projected once, never rewritten, and tombstoned only with the merge that added it. */
const APPEND_ONLY_TYPE: ProjectedCanvasType = 'canvas-timeline';
const boardOf = (payload: unknown): unknown => (payload as { boardId?: unknown } | null)?.boardId;
const isMergedMessage = (payload: unknown): boolean =>
  isMergedMessageId((payload as { clientMessageId?: unknown } | null)?.clientMessageId);

/** One record the board's rows say should exist. A `deleted` one is a tombstone. */
export interface DesiredCanvasRecord {
  entityType: ProjectedCanvasType;
  clientEntityId: string;
  payload: Record<string, unknown>;
  occurredAt: Date;
  deleted: boolean;
  /** The person (or the agent / system marker) who last WROTE the row (`updatedBy`), when it records one: the projection is attributed to them, not to the platform. */
  actorId?: string | null;
}

/** What `sync_records` already holds for one of those records. */
export interface ProjectedCanvasRecord {
  entityType: string;
  clientEntityId: string;
  version: number;
  destinationKey: string;
  payloadHash: string;
  payload: unknown;
  deletedAt: Date | null;
}

export interface CanvasProjectionChange extends DesiredCanvasRecord {
  operation: 'create' | 'update' | 'delete';
  version: number;
  /**
   * A board record whose only change is the server-owned `canvasRevision`: its payload is refreshed AT ITS CURRENT VERSION
   * (no new optimistic version, no change row). See {@link isRevisionOnlyBoardChange}.
   */
  revisionOnly?: true;
}

/** The board fields the projection names besides the header: compared only when the stored record carries them. */
const BOARD_PLACEMENT_FIELDS = ['folder', 'branchParentId'] as const;

const isPlainRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * Whether a board record moved ONLY in its server-owned `canvasRevision`. Every object or edge write moves the board's
 * revision, the device's own included; re-versioning the board record for it put the record's optimistic version ahead of
 * the device's header mapping, so the device's next rename or mode switch came back `base_version_conflict` and was shown
 * as "1 edit needs your decision" with nobody else on the board. The push gate reads this version (`findMapping`), so only
 * a change of title, mode, folder or lineage moves it.
 *
 * A device's push stores the title, the mode and, once somebody filed the board, the folder (`importSyncedCanvasBoard`),
 * never the lineage: a folder or lineage the stored record does not carry is not a change of it (else every header push of
 * a branch, or of a board filed before its record said so, was re-versioned at once and the device's next header edit was
 * refused again). Present on both sides, null and absent are the same.
 */
export function isRevisionOnlyBoardChange(entityType: string, stored: unknown, desired: unknown): boolean {
  if (entityType !== 'canvas-board' || !isPlainRecord(stored) || !isPlainRecord(desired)) return false;
  const fields = ['title', 'mode', ...BOARD_PLACEMENT_FIELDS.filter((field) => field in stored)];
  return fields.every((field) => canonicalJson(stored[field] ?? null) === canonicalJson(desired[field] ?? null));
}

export type SessionRow = Pick<typeof creationSessions.$inferSelect, 'id' | 'title' | 'mode' | 'status' | 'updatedAt'> & {
  canvasRevision?: number | null;
  folder?: string | null;
  branchParentId?: string | null;
};
type ObjectRow = typeof creationSessionObjects.$inferSelect;
type EdgeRow = typeof creationSessionConnections.$inferSelect;
type TimelineRow = Pick<typeof creationSessionTimeline.$inferSelect, 'id' | 'sessionId' | 'clientMessageId' | 'messageRole' | 'body' | 'metadata' | 'createdAt'>;

export const recordKey = (entityType: string, clientEntityId: string): string => `${entityType}:${clientEntityId}`;

/** The board record. `canvasRevision` is server-owned: the push importer reads only `title` and `mode`. */
export function boardPayload(row: Pick<SessionRow, 'title' | 'mode' | 'canvasRevision' | 'folder' | 'branchParentId'>): Record<string, unknown> {
  return {
    title: row.title, mode: row.mode, canvasRevision: Number(row.canvasRevision ?? 1),
    ...(row.folder !== undefined ? { folder: row.folder } : {}),
    ...(row.branchParentId !== undefined ? { branchParentId: row.branchParentId } : {}),
  };
}

export function objectPayload(row: ObjectRow): Record<string, unknown> {
  return {
    boardId: row.sessionId,
    kind: row.kind,
    resourceType: row.resourceType ?? null,
    resourceId: row.resourceId ?? null,
    resourceRevision: row.resourceRevision ?? null,
    canvasData: row.canvasData,
    content: row.content ?? null,
  };
}

export function edgePayload(row: EdgeRow): Record<string, unknown> {
  return {
    boardId: row.sessionId,
    source: row.sourceObjectId,
    target: row.targetObjectId,
    kind: row.kind,
    label: row.label ?? null,
    metadata: row.metadata ?? null,
  };
}

const timelineMessageIdOf = (row: Pick<TimelineRow, 'id' | 'clientMessageId'>): string => row.clientMessageId || `server:${row.id}`;

/**
 * One transcript message, in the shape the device writes (`importSyncedCanvasTimeline.ts` documents it).
 * A row with no client message id gets the stable `server:<rowId>`.
 */
export function timelinePayload(boardId: string, row: TimelineRow): Record<string, unknown> {
  const metadata = row.metadata && typeof row.metadata === 'object' && Object.keys(row.metadata).length > 0 ? row.metadata : undefined;
  return {
    boardId,
    clientMessageId: timelineMessageIdOf(row),
    role: row.messageRole,
    body: row.body,
    ...(metadata ? { metadata } : {}),
    createdAt: row.createdAt.toISOString(),
  };
}

/** The records a board's current rows should project to. A deleted board is a tombstone; its objects and edges go with it (its transcript never does). */
export function desiredBoardRecords(
  session: SessionRow,
  objects: readonly ObjectRow[],
  edges: readonly EdgeRow[],
  timeline: readonly TimelineRow[] = [],
): DesiredCanvasRecord[] {
  const gone = session.status === 'deleted';
  const board: DesiredCanvasRecord = {
    entityType: 'canvas-board', clientEntityId: session.id, payload: boardPayload(session), occurredAt: session.updatedAt, deleted: gone,
  };
  if (gone) return [board];
  return [
    board,
    ...objects.map((row): DesiredCanvasRecord => ({ entityType: 'canvas-object', clientEntityId: row.id, payload: objectPayload(row), occurredAt: row.updatedAt, deleted: false, actorId: row.updatedBy ?? null })),
    // An edge row records only who CREATED it, never who last changed it: it names nobody (the platform).
    ...edges.map((row): DesiredCanvasRecord => ({ entityType: 'canvas-edge', clientEntityId: row.id, payload: edgePayload(row), occurredAt: row.createdAt, deleted: false })),
    ...timeline.map((row): DesiredCanvasRecord => ({
      entityType: 'canvas-timeline',
      clientEntityId: canvasTimelineRecordId(session.id, timelineMessageIdOf(row)),
      payload: timelinePayload(session.id, row),
      occurredAt: row.createdAt,
      deleted: false,
    })),
  ];
}

/**
 * Pure: the writes that bring the projection in line with the board. A record already projected
 * under ANOTHER destination is left to that destination (its owner keeps writing it). A transcript
 * message is append-only: created when missing, never updated (a device-pushed message keeps the
 * payload its push stored, so it is not written twice) and never tombstoned. The one exception is a
 * message that a merge copied in from another session: it goes when the merge is taken back, and stays
 * like every other when the whole board is deleted.
 */
export function planCanvasProjection(
  desired: readonly DesiredCanvasRecord[],
  existing: readonly ProjectedCanvasRecord[],
  scopeKey: string,
  now: Date,
): CanvasProjectionChange[] {
  const stored = new Map(existing.map((row) => [recordKey(row.entityType, row.clientEntityId), row]));
  const changes: CanvasProjectionChange[] = [];
  const wanted = new Set<string>();
  for (const record of desired) {
    const key = recordKey(record.entityType, record.clientEntityId);
    wanted.add(key);
    const current = stored.get(key);
    if (!current) {
      if (!record.deleted) changes.push({ ...record, operation: 'create', version: 1 });
      continue;
    }
    if (current.destinationKey !== scopeKey || record.entityType === APPEND_ONLY_TYPE) continue;
    const dead = current.deletedAt !== null;
    if (record.deleted ? dead : !dead && current.payloadHash === hashSyncPayload(record.payload)) continue;
    if (!record.deleted && !dead && isRevisionOnlyBoardChange(record.entityType, current.payload, record.payload)) {
      changes.push({ ...record, operation: 'update', version: current.version, revisionOnly: true });
      continue;
    }
    changes.push({
      ...record,
      ...(record.deleted ? { payload: tombstonePayload(record.entityType, record.payload) } : {}),
      operation: record.deleted ? 'delete' : 'update',
      version: current.version + 1,
    });
  }
  const deletedBoards = new Set<unknown>(desired.filter((record) => record.entityType === 'canvas-board' && record.deleted).map((record) => record.clientEntityId));
  for (const current of existing) {
    const key = recordKey(current.entityType, current.clientEntityId);
    if (wanted.has(key) || current.deletedAt !== null || current.destinationKey !== scopeKey) continue;
    if (current.entityType === APPEND_ONLY_TYPE && (!isMergedMessage(current.payload) || deletedBoards.has(boardOf(current.payload)))) continue;
    // A row the board no longer has: tombstone it (`tombstonePayload` keeps the boardId pull finds it by).
    changes.push({
      entityType: current.entityType as ProjectedCanvasType,
      clientEntityId: current.clientEntityId,
      payload: tombstonePayload(current.entityType, current.payload),
      occurredAt: now,
      deleted: true,
      operation: 'delete',
      version: current.version + 1,
    });
  }
  return changes;
}

const SERVER_PROVENANCE = {
  actorId: PLATFORM_ACTOR,
  deviceId: SERVER_CANVAS_DEVICE_ID,
  source: 'platform',
  evidence: CLIENT_REPORTED_EVIDENCE,
} as const;

/** The provenance of one projected record: the person who last WROTE the row when it names one, else the platform. */
export const provenanceOf = (change: Pick<CanvasProjectionChange, 'actorId'>) => (change.actorId ? { ...SERVER_PROVENANCE, actorId: change.actorId } : SERVER_PROVENANCE);

/**
 * Drop the updates that change nothing but KEY ORDER. The payload hash is taken over the JSON text:
 * a pushed card hashes in the order the device wrote it, while the row read back from `jsonb` comes in
 * jsonb's own key order. Comparing the hash alone made every pushed card re-project as a new version
 * authored by the platform - the device's own echo with nothing changed - so the device's next local
 * edit looked like someone else's. An update whose desired payload equals the stored one in canonical
 * (key-sorted) form is not a change.
 *
 * The stored `payloadHash` of a dropped row is left as it is: this filter is stateless and cheap on every
 * reconcile, nothing but the planner reads that hash, and refreshing it would add one write per row per
 * reconcile for no reader.
 */
export function withoutReorderOnlyUpdates(
  changes: readonly CanvasProjectionChange[],
  existing: readonly ProjectedCanvasRecord[],
): CanvasProjectionChange[] {
  const stored = new Map(existing.map((row) => [recordKey(row.entityType, row.clientEntityId), row]));
  return changes.filter((change) => {
    if (change.operation !== 'update') return true;
    const current = stored.get(recordKey(change.entityType, change.clientEntityId));
    return !current || current.deletedAt !== null || canonicalJson(current.payload) !== canonicalJson(change.payload);
  });
}
