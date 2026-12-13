/**
 * The steps every synced-canvas importer (board, object, edge, media, timeline) shares,
 * written once: answering a replayed create, gating an
 * update or delete against its mapping, committing one board edit, and deleting a row that
 * lives on a board.
 *
 * What differs per entity — the table lookup, the event type, the edit's statements — is a
 * narrow typed parameter; everything else is here, so a fix lands in every importer.
 */

import type { Db, Tx } from '../../../infrastructure/database/connection';
import {
  appliedExisting,
  appliedNew,
  conflict,
  mutateGate,
  rejected,
  sameCanonical,
  type BoundedImportOutcome,
} from '../../sync/importers';
import type { SyncEntityMappingRow, SyncEventInput, SyncImportContext } from '../../sync/syncPorts';
import { applyBoardEdit, type BoardEdit } from '../boardEditWriter';
import { resolveBoardForSync } from './canvasSyncAccess';
import { canvasWriteFailure, editOutcome } from './canvasSyncOutcome';
import type { CanvasSyncPorts } from './canvasSyncPorts';
import { canvasRowId, payloadRecord, readBoardId } from './canvasSyncPayload';

/**
 * A create for an entity that is already mapped: the same payload is a replay
 * (acknowledged as it stands), a different one is a conflict, another destination is
 * refused. Null when there is no mapping and the create should proceed.
 */
export function replayExistingCreate(
  ctx: SyncImportContext,
  mapping: SyncEntityMappingRow | null,
  stored: unknown,
): BoundedImportOutcome | null {
  if (!mapping) return null;
  if (mapping.destinationKey !== ctx.destinationKey) return rejected('destination_mismatch');
  if (sameCanonical(mapping, stored)) return appliedExisting(mapping, stored);
  return conflict(mapping, 'entity_already_imported');
}

export type MutationTarget =
  | { kind: 'outcome'; outcome: BoundedImportOutcome }
  | { kind: 'target'; current: SyncEntityMappingRow };

/** The update / delete gate: the mapping must exist, match the destination and win the conflict check. */
export function gateMutation(
  event: SyncEventInput,
  ctx: SyncImportContext,
  mapping: SyncEntityMappingRow | null,
  tombstone?: unknown,
): MutationTarget {
  const gate = tombstone === undefined ? mutateGate(event, ctx, mapping) : mutateGate(event, ctx, mapping, tombstone);
  if (gate) return { kind: 'outcome', outcome: gate };
  return { kind: 'target', current: mapping as SyncEntityMappingRow };
}

export type MappedRowTarget =
  | { kind: 'outcome'; outcome: BoundedImportOutcome }
  | { kind: 'target'; current: SyncEntityMappingRow; id: string };

/** `gateMutation`, plus the mapped server id as a valid canvas row id. */
export function gateMappedRow(
  event: SyncEventInput,
  ctx: SyncImportContext,
  mapping: SyncEntityMappingRow | null,
  tombstone?: unknown,
): MappedRowTarget {
  const gated = gateMutation(event, ctx, mapping, tombstone);
  if (gated.kind === 'outcome') return gated;
  const id = canvasRowId(gated.current.serverId);
  if (!id) return { kind: 'outcome', outcome: rejected('server_id_invalid') };
  return { kind: 'target', current: gated.current, id };
}

/** The part of a board edit that is the entity's own; the author, board and idempotency key are filled in here. */
export type EntityBoardEdit = Omit<BoardEdit, 'sessionId' | 'tenantId' | 'authorUserId' | 'idempotencyKey'>;

/**
 * Apply one edit to a board and answer it. A write that throws is reported and held
 * (`canvasWriteFailure`). When `schedule` is given and the edit applied, the board's
 * snapshot is registered after commit, attributed to the saver (`ctx.auth.userId`).
 */
export async function commitBoardEntityEdit(
  tx: Tx,
  ctx: SyncImportContext,
  event: SyncEventInput,
  session: { id: string; tenantId: number },
  edit: EntityBoardEdit,
  entity: { serverId: string; stored: unknown; mapping: SyncEntityMappingRow | null },
  failure: { source: string; operation: string },
  schedule: CanvasSyncPorts | null,
): Promise<BoundedImportOutcome> {
  try {
    const result = await applyBoardEdit(tx, {
      ...edit,
      sessionId: session.id,
      tenantId: session.tenantId,
      authorUserId: ctx.auth.userId,
      idempotencyKey: `sync:${event.eventId}`,
    });
    if (schedule && result.status === 'applied') {
      ctx.afterCommit(schedule.scheduleSnapshot(session.tenantId, session.id, ctx.auth.userId));
    }
    return editOutcome(result, { ...entity, destinationKey: ctx.destinationKey });
  } catch (error) {
    return canvasWriteFailure(error, failure.source, failure.operation);
  }
}

/** What differs between deleting an object and deleting an edge. */
export interface BoardChildDelete {
  /** The importer's own invalid-payload code, for a payload whose board id is malformed. */
  invalidCode: string;
  failure: { source: string; operation: string };
  /** The board the row is on now, for a tombstone that names none; null when the row is gone. */
  boardOf(db: Db, tenantId: number, id: string): Promise<string | null>;
  eventType: string;
  eventPayload(id: string): Record<string, unknown>;
  content(db: Db, session: { id: string; tenantId: number }, id: string, now: Date): unknown[];
}

/**
 * Delete a row that lives on a board (an object, an edge). A tombstone may carry no
 * payload: the board is then wherever the row still is. A row already gone, or on a
 * deleted board, is acknowledged.
 */
export async function deleteBoardChild(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
  ports: CanvasSyncPorts,
  spec: BoardChildDelete,
): Promise<BoundedImportOutcome> {
  const tombstone = null;
  const target = gateMappedRow(event, ctx, mapping, tombstone);
  if (target.kind === 'outcome') return target.outcome;
  const { current, id } = target;
  const db = tx as unknown as Db;
  const raw = payloadRecord(event.payload);
  const named = raw ? readBoardId(raw, spec.invalidCode) : null;
  const boardId = named?.ok ? named.value : await spec.boardOf(db, ctx.auth.tenantId, id);
  const gone = appliedNew(current.serverId, current.serverVersion + 1, ctx.destinationKey, tombstone);
  if (!boardId) return gone;
  const board = await resolveBoardForSync(tx, ctx, boardId, { minimum: 'editor', allowDeleted: true });
  if (board.kind === 'outcome') return board.outcome;
  const { session } = board.access;
  if (session.status === 'deleted') return gone;
  return commitBoardEntityEdit(
    tx,
    ctx,
    event,
    session,
    {
      eventType: spec.eventType,
      eventPayload: spec.eventPayload(id),
      content: (editDb, now) => spec.content(editDb, session, id, now),
    },
    { serverId: id, stored: tombstone, mapping: current },
    spec.failure,
    ports,
  );
}
