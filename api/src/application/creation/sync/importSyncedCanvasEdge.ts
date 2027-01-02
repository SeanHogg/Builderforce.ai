/**
 * Import one canvas EDGE (a connection between two cards) from a device's journal.
 *
 * Payload: `{ boardId, source, target, kind?, data?: { label?, metadata? } }`. The edge's
 * id is the client's edge uuid and is the server row id. Both endpoints must be objects of
 * the board already; an endpoint that has not landed is a HOLD (`dependency_pending`) —
 * the device lists both objects' creates in `dependsOn`, and a raced edge is retried, not
 * lost. Writes go through the same per-edit seam as an object (`applyBoardEdit`,
 * `connectionUpsertStatement`), under the same editor-or-above board gate.
 *
 * Deleting an object removes its edges by foreign-key cascade, so a later delete of one of
 * those edges finds nothing and is acknowledged.
 */

import { isCreationConnectionKind } from '@builderforce/creation-canvas-contract';
import { conflict, pending, rejected } from '../../sync/importers/importOutcomes';
import {
  MAX_CREATION_CONNECTIONS,
  connectionDeleteStatement,
  connectionUpsertStatement,
  type GraphConnectionInput,
} from '../creationGraphWriter';
import { boardOfConnection, countBoardConnections } from './canvasGraphReads';
import { canvasRowId, payloadRecord, readBoardId, type Parsed } from './canvasSyncPayload';
import { createBoardChildImporter } from './boardChildImporter';
import { lockConnectionEnds } from './syncedObjectLock';

const SOURCE = 'importSyncedCanvasEdge.ts';
const INVALID = 'canvas_edge_invalid';
const MAX_METADATA_JSON_CHARS = 20_000;

interface EdgeFields {
  boardId: string;
  edge: GraphConnectionInput;
}

function readEdge(payload: unknown, edgeId: string): Parsed<EdgeFields> {
  const raw = payloadRecord(payload);
  if (!raw) return { ok: false, detail: 'payload_invalid' };
  const board = readBoardId(raw, INVALID);
  if (!board.ok) return board;
  const source = canvasRowId(raw.source);
  const target = canvasRowId(raw.target);
  if (!source || !target) return { ok: false, detail: INVALID };
  if (raw.kind !== undefined && !isCreationConnectionKind(raw.kind)) return { ok: false, detail: INVALID };
  const data = raw.data === undefined || raw.data === null ? {} : payloadRecord(raw.data);
  if (!data) return { ok: false, detail: INVALID };
  const label = data.label === undefined || data.label === null ? null : data.label;
  if (label !== null && (typeof label !== 'string' || label.length > 255)) return { ok: false, detail: INVALID };
  const metadata = data.metadata === undefined || data.metadata === null ? null : payloadRecord(data.metadata);
  if (data.metadata !== undefined && data.metadata !== null && !metadata) return { ok: false, detail: INVALID };
  if (metadata && JSON.stringify(metadata).length > MAX_METADATA_JSON_CHARS) return { ok: false, detail: INVALID };
  return {
    ok: true,
    value: {
      boardId: board.value,
      edge: {
        id: edgeId,
        sourceObjectId: source,
        targetObjectId: target,
        kind: typeof raw.kind === 'string' ? raw.kind : 'reference',
        label,
        metadata,
      },
    },
  };
}

function canonical({ boardId, edge }: EdgeFields) {
  return {
    boardId,
    source: edge.sourceObjectId,
    target: edge.targetObjectId,
    kind: edge.kind ?? 'reference',
    label: edge.label ?? null,
    metadata: edge.metadata ?? null,
  };
}

/** Apply one already-validated edge mutation inside the push's unit of work. */
export const importSyncedCanvasEdge = createBoardChildImporter<EdgeFields>({
  entityType: 'canvas-edge',
  source: SOURCE,
  invalidCode: INVALID,
  operations: { create: 'createEdge', update: 'updateEdge', remove: 'deleteEdge' },
  parse: readEdge,
  canonical,
  rowId: ({ edge }) => edge.id,
  async read(db, { session, mapping, ctx }, { edge }) {
    if (mapping && await boardOfConnection(db, session.tenantId, edge.id) !== session.id) {
      return conflict(mapping, 'canvas_edge_deleted_remotely');
    }
    const { ends, refusal } = await lockConnectionEnds(db, ctx, session.id, edge.id, edge);
    if (!ends.has(edge.sourceObjectId) || !ends.has(edge.targetObjectId)) return pending('canvas_edge_endpoint_pending');
    if (!mapping && await countBoardConnections(db, session.id) >= MAX_CREATION_CONNECTIONS) return rejected('canvas_edge_limit');
    return refusal;
  },
  upsert: {
    createdEvent: 'connection.created',
    updatedEvent: 'connection.updated',
    eventPayload: ({ edge }) => ({ connectionId: edge.id }),
    statements: (db, { session, userId }, { edge }) => [connectionUpsertStatement(db, session.id, edge, userId)],
  },
  remove: {
    boardOf: boardOfConnection,
    refuse: async (db, ctx, boardId, id) => (await lockConnectionEnds(db, ctx, boardId, id, null)).refusal,
    eventType: 'connection.deleted',
    eventPayload: (id) => ({ connectionId: id }),
    content: (editDb, session, id) => [connectionDeleteStatement(editDb, session.id, id)],
  },
});
