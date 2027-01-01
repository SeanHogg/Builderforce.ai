/**
 * The importer for a row that lives ON a board and is its own entity (a canvas object, a
 * canvas edge), written once. An entity is data: how its payload is read, what its mapping
 * hash is taken over, which checks run before a write, which statements an upsert runs and
 * how a delete is done. Everything else — the board gate, the create replay, the update
 * gate, the one-edit commit and the snapshot that is scheduled only when the edit applied —
 * is here, so a fix lands in every board-child entity.
 */

import type { Db } from '../../../infrastructure/database/connection';
import { appliedExisting, rejected, sameCanonical } from '../../sync/importers/importOutcomes';
import { defineSyncImporter, type SyncCall, type SyncImporter } from '../../sync/importers/defineSyncImporter';
import type { SyncEntityMappingRow, SyncImportContext, BoundedImportOutcome } from '../../sync/syncPorts';
import type { SessionAccess } from '../sessionAccess';
import { resolveBoardForSync } from './canvasSyncAccess';
import type { CanvasSyncPorts } from './canvasSyncPorts';
import { canvasRowId, type Parsed } from './canvasSyncPayload';
import {
  commitBoardEntityEdit,
  deleteBoardChild,
  gateBoardRecord,
  gateReplayedCreate,
  placeOfRecord,
  type BoardChildDelete,
} from './syncedImportShared';

type BoardSession = SessionAccess['session'];

/** What a pre-write check is told about the write it is guarding. */
export interface BoardChildWrite {
  session: BoardSession;
  userId: string;
  ctx: SyncImportContext;
  /** The entity's mapping; null for a create. */
  mapping: SyncEntityMappingRow | null;
}

/** What differs between the board-child entities; the parameters are all there is. */
export interface BoardChildSpec<Fields extends { boardId: string }> {
  entityType: string;
  /** The importer's file, named on a write failure. */
  source: string;
  /** The importer's own invalid-payload code. */
  invalidCode: string;
  /** The write-failure operation of each route. */
  operations: { create: string; update: string; remove: string };
  parse(payload: unknown, rowId: string): Parsed<Fields>;
  /** What the mapping's hash is taken over: the entity as it will be stored. */
  canonical(fields: Fields): unknown;
  rowId(fields: Fields): string;
  /** The reads that gate a write; an outcome answers the event instead, null lets it proceed. */
  read(db: Db, write: BoardChildWrite, fields: Fields): Promise<BoundedImportOutcome | null>;
  /** What is stored instead when part of the payload may not be, and the `detail` that says so; null stores it as sent. */
  settle?(db: Db, write: BoardChildWrite, fields: Fields): Promise<{ fields: Fields; detail: string } | null>;
  upsert: {
    createdEvent: string;
    updatedEvent: string;
    eventPayload(fields: Fields): Record<string, unknown>;
    /** The object the event concerns, when it names one. */
    eventObjectId?(fields: Fields): string;
    statements(db: Db, write: BoardChildWrite, fields: Fields): unknown[];
  };
  remove: Pick<BoardChildDelete, 'boardOf' | 'refuse' | 'eventType' | 'eventPayload' | 'content'>;
}

async function upsertRow<Fields extends { boardId: string }>(
  spec: BoardChildSpec<Fields>,
  call: SyncCall,
  session: BoardSession,
  mapping: SyncEntityMappingRow | null,
  ports: CanvasSyncPorts,
  sent: Fields,
  operation: string,
): Promise<BoundedImportOutcome> {
  const { event, ctx, tx } = call;
  const write: BoardChildWrite = { session, userId: ctx.auth.userId, ctx, mapping };
  const refused = await spec.read(tx as unknown as Db, write, sent);
  if (refused) return refused;
  const settled = await spec.settle?.(tx as unknown as Db, write, sent);
  const fields = settled?.fields ?? sent;
  const { upsert } = spec;
  const outcome = await commitBoardEntityEdit(
    tx,
    ctx,
    event,
    session,
    {
      eventType: mapping ? upsert.updatedEvent : upsert.createdEvent,
      ...(upsert.eventObjectId ? { eventObjectId: upsert.eventObjectId(fields) } : {}),
      eventPayload: upsert.eventPayload(fields),
      content: (editDb) => upsert.statements(editDb, write, fields),
      // The conflict update is scoped to this board: no row back means the id is another board's row.
      refuse: ([upserted]) => (Array.isArray(upserted) && upserted.length > 0 ? null : spec.invalidCode),
    },
    { serverId: spec.rowId(fields), stored: spec.canonical(fields), mapping },
    { source: spec.source, operation },
    ports,
  );
  return settled && outcome.status === 'applied' ? { ...outcome, detail: settled.detail } : outcome;
}

async function createRow<Fields extends { boardId: string }>(
  spec: BoardChildSpec<Fields>,
  call: SyncCall,
  mapping: SyncEntityMappingRow | null,
  ports: CanvasSyncPorts,
): Promise<BoundedImportOutcome> {
  const id = canvasRowId(call.event.clientEntityId);
  if (!id) return rejected(spec.invalidCode);
  const parsed = spec.parse(call.event.payload, id);
  if (!parsed.ok) return rejected(parsed.detail);
  const { ctx, tx } = call;
  const replay = await gateReplayedCreate(tx, ctx, mapping, placeOfRecord(call.event, mapping), spec.canonical(parsed.value));
  if (replay) return replay;
  const board = await resolveBoardForSync(tx, ctx, parsed.value.boardId, { minimum: 'editor' });
  if (board.kind === 'outcome') return board.outcome;
  return upsertRow(spec, call, board.access.session, null, ports, parsed.value, spec.operations.create);
}

async function updateRow<Fields extends { boardId: string }>(
  spec: BoardChildSpec<Fields>,
  call: SyncCall,
  mapping: SyncEntityMappingRow | null,
  ports: CanvasSyncPorts,
): Promise<BoundedImportOutcome> {
  const target = await gateBoardRecord(call.event, call.ctx, call.tx, mapping, placeOfRecord(call.event, mapping));
  if (target.kind === 'outcome') return target.outcome;
  const { current, id, session } = target;
  const parsed = spec.parse(call.event.payload, id);
  if (!parsed.ok) return rejected(parsed.detail);
  const stored = spec.canonical(parsed.value);
  if (sameCanonical(current, stored)) return appliedExisting(current, stored);
  if (session.status === 'deleted') return rejected('canvas_board_deleted');
  return upsertRow(spec, call, session, current, ports, parsed.value, spec.operations.update);
}

function removeRow<Fields extends { boardId: string }>(
  spec: BoardChildSpec<Fields>,
  { event, ctx, tx }: SyncCall,
  mapping: SyncEntityMappingRow | null,
  ports: CanvasSyncPorts,
): Promise<BoundedImportOutcome> {
  return deleteBoardChild(event, ctx, tx, mapping, ports, {
    ...spec.remove,
    failure: { source: spec.source, operation: spec.operations.remove },
  });
}

/** The importer for one board-child entity: the shared routes, driven by its spec. */
export function createBoardChildImporter<Fields extends { boardId: string }>(
  spec: BoardChildSpec<Fields>,
): SyncImporter<[CanvasSyncPorts]> {
  return defineSyncImporter<[CanvasSyncPorts]>(spec.entityType, {
    create: (call, mapping, ports) => createRow(spec, call, mapping, ports),
    update: (call, mapping, ports) => updateRow(spec, call, mapping, ports),
    remove: (call, mapping, ports) => removeRow(spec, call, mapping, ports),
  });
}
