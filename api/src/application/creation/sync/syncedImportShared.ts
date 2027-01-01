/**
 * The steps every synced-canvas importer (board, object, edge, media, timeline) shares,
 * written once: deciding a change on the board its record is on, answering a replayed
 * create, committing one board edit, and deleting a row that lives on a board.
 *
 * Access is resolved before the event is answered. What differs per entity — the table lookup,
 * the event type, the edit's statements — is a narrow typed parameter; everything else is here,
 * so a fix lands in every importer.
 */

import type { Db, Tx } from '../../../infrastructure/database/connection';
import { appliedExisting, appliedNew, conflict, mutateGate, rejected, sameCanonical } from '../../sync/importers/importOutcomes';
import type { SyncEntityMappingRow, SyncEventInput, SyncImportContext, BoundedImportOutcome } from '../../sync/syncPorts';
import { tombstonePayload } from '../../sync/tombstone';
import type { StorageGuardOptions } from '../../storage/tenantStorageCap';
import { applyBoardEdit, type BoardEdit } from '../boardEditWriter';
import type { SessionAccess } from '../sessionAccess';
import { resolveRecordBoard, type RecordPlace } from './canvasSyncAccess';
import { canvasWriteFailure, editOutcome } from './canvasSyncOutcome';
import type { CanvasSyncPorts } from './canvasSyncPorts';
import { boardIdIn, canvasRowId } from './canvasSyncPayload';

/** A delete's bookkeeping lands at the storage cap too: a capped workspace must be able to make room. */
export const DELETE_GUARD: StorageGuardOptions = { exempt: 'cleanup' };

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

/**
 * {@link replayExistingCreate} for a caller who may write the board the mapped record is on; the refusal for one who may not.
 * `repeated`: what this entity says itself of a repeated create, asked first; null leaves it to the rule above.
 */
export async function gateReplayedCreate(
  tx: Tx,
  ctx: SyncImportContext,
  mapping: SyncEntityMappingRow | null,
  place: RecordPlace,
  stored: unknown,
  repeated?: (current: SyncEntityMappingRow, session: SessionAccess['session']) => Promise<BoundedImportOutcome | null>,
): Promise<BoundedImportOutcome | null> {
  if (mapping?.destinationKey === ctx.destinationKey) {
    const board = await resolveRecordBoard(tx, ctx, place);
    if (board.kind === 'outcome') return board.outcome;
    const answer = await repeated?.(mapping, board.access.session);
    if (answer) return answer;
  }
  return replayExistingCreate(ctx, mapping, stored);
}

/**
 * Where a record the server holds is, ONE rule for a repeated create, an update and a delete: the board
 * its stored record names. No table is read for it: a row is looked up only once access to that board is
 * resolved, in the workspace the board is in.
 */
export function placeOfRecord(event: SyncEventInput, mapping: SyncEntityMappingRow | null): RecordPlace {
  return { boardId: boardIdIn(mapping?.payload), named: boardIdIn(event.payload) };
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

export type BoardRecordTarget =
  | { kind: 'outcome'; outcome: BoundedImportOutcome }
  | { kind: 'target'; current: SyncEntityMappingRow; id: string; session: SessionAccess['session'] };

/**
 * `gateMappedRow` for a caller who may write the board the record is on. Only "nothing is mapped
 * here" and "it belongs to another destination" are answered without asking: they say nothing about
 * a board. The board may be a deleted one; what that means is the caller's to decide.
 */
export async function gateBoardRecord(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
  place: RecordPlace,
  tombstone?: unknown,
): Promise<BoardRecordTarget> {
  const gated = gateMappedRow(event, ctx, mapping, tombstone);
  if (gated.kind === 'outcome' && mapping?.destinationKey !== ctx.destinationKey) return gated;
  const board = await resolveRecordBoard(tx, ctx, place);
  if (board.kind === 'outcome') return board;
  if (gated.kind === 'outcome') return gated;
  return { ...gated, session: board.access.session };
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
  failure: { source: string; operation: string };
  /** The board of this workspace the row is on now; null when the row is gone. */
  boardOf(db: Db, tenantId: number, id: string): Promise<string | null>;
  /** A reason not to delete the row just now (another person holds it); null lets it proceed. */
  refuse?(db: Db, ctx: SyncImportContext, boardId: string, id: string): Promise<BoundedImportOutcome | null>;
  eventType: string;
  eventPayload(id: string): Record<string, unknown>;
  content(db: Db, session: { id: string; tenantId: number }, id: string, now: Date): unknown[];
}

/**
 * Delete a row that lives on a board (an object, an edge). The client sends the row's last payload,
 * `boardId` included; an event without one is accepted too. A row already gone, or on a deleted
 * board, is acknowledged; one that is on another board than its record says is left alone.
 */
export async function deleteBoardChild(
  event: SyncEventInput,
  ctx: SyncImportContext,
  tx: Tx,
  mapping: SyncEntityMappingRow | null,
  ports: CanvasSyncPorts,
  spec: BoardChildDelete,
): Promise<BoundedImportOutcome> {
  const db = tx as unknown as Db;
  const tombstone = tombstonePayload(event.entityType, mapping?.payload);
  const target = await gateBoardRecord(event, ctx, tx, mapping, placeOfRecord(event, mapping), tombstone);
  if (target.kind === 'outcome') return target.outcome;
  const { current, id, session } = target;
  const rowBoard = await spec.boardOf(db, session.tenantId, id);
  if (rowBoard && rowBoard !== session.id) return rejected('canvas_board_forbidden');
  if (!rowBoard || session.status === 'deleted') {
    return appliedNew(current.serverId, current.serverVersion + 1, ctx.destinationKey, tombstone);
  }
  const refused = await spec.refuse?.(db, ctx, session.id, id);
  if (refused) return refused;
  return commitBoardEntityEdit(
    tx,
    ctx,
    event,
    session,
    {
      eventType: spec.eventType,
      eventPayload: spec.eventPayload(id),
      content: (editDb, now) => spec.content(editDb, session, id, now),
      guard: DELETE_GUARD,
    },
    { serverId: id, stored: tombstone, mapping: current },
    spec.failure,
    ports,
  );
}
