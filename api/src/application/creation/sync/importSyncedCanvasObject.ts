/**
 * Import one canvas OBJECT (a card on a board) from a device's journal.
 *
 * One object per event, written through the canvas context's per-edit seam: the object
 * statement (`objectUpsertStatement` / `objectDeleteStatements`) and the revision bump +
 * event (`applyBoardEdit`) — the same building blocks the whole-graph `PUT /:id/graph`
 * shares. The board's snapshot is NOT written per event; the importer registers it with
 * `afterCommit` and the scheduler collapses a chunk's edits into one.
 *
 * The object's id is the client's node uuid and is the server row id. A board the event
 * names that has not landed yet is a HOLD (`dependency_pending`); a board the caller may
 * not write — a viewer, a commenter — is a refusal. A resource the card references (a
 * project, task, agent ...) is validated against the caller's workspace by the same gate
 * every graph write passes (`resourceAccess.ts`).
 *
 * An object another person holds a lock on keeps its content and its place on the board
 * (`syncedObjectLock.ts`, the board routes' rule); the change is a hold until the lease ends.
 *
 * Updating an object a collaborator has since deleted is a CONFLICT (the device keeps its
 * value and offers a restore), never a silent re-insert. Deleting one that is already
 * gone is acknowledged.
 *
 * A room a newer client made keeps its stored design when the sender does not declare it reads that version
 * (`contentKeepingStoredRoom`, the rule of the whole-graph write); the rest of the edit applies and the receipt's `detail` says so.
 */

import { contentKeepingStoredRoom, isCreationObjectKind } from '@builderforce/creation-canvas-contract';
import { conflict, rejected } from '../../sync/importers/importOutcomes';
import { MAX_CREATION_OBJECTS, objectDeleteStatements, objectUpsertStatement, type GraphObjectInput } from '../creationGraphWriter';
import { ROOM_KEPT_CODE, removedRoomsOf } from '../storedRoomGuard';
import { validateResourceAccess } from '../resourceAccess';
import { boardOfObject, countBoardObjects, objectsOnBoard, storedObjectContent } from './canvasGraphReads';
import { optionalText, payloadRecord, readBoardId, type Parsed } from './canvasSyncPayload';
import { createBoardChildImporter } from './boardChildImporter';
import { refuseHeldObject } from './syncedObjectLock';

const SOURCE = 'importSyncedCanvasObject.ts';
const INVALID = 'canvas_object_invalid';
/** A card's content is a document, not a blob: bound what one event may carry. */
const MAX_OBJECT_JSON_CHARS = 1_000_000;

interface ObjectFields {
  boardId: string;
  object: GraphObjectInput;
}

function readObject(payload: unknown, objectId: string): Parsed<ObjectFields> {
  const raw = payloadRecord(payload);
  if (!raw) return { ok: false, detail: 'payload_invalid' };
  const board = readBoardId(raw, INVALID);
  if (!board.ok) return board;
  if (!isCreationObjectKind(raw.kind)) return { ok: false, detail: INVALID };
  const resourceType = optionalText(raw.resourceType, 64);
  const resourceId = optionalText(raw.resourceId, 128);
  const resourceRevision = optionalText(raw.resourceRevision, 128);
  if (!resourceType.ok || !resourceId.ok || !resourceRevision.ok) return { ok: false, detail: INVALID };
  const canvasData = raw.canvasData === undefined ? {} : payloadRecord(raw.canvasData);
  if (!canvasData) return { ok: false, detail: INVALID };
  const content = raw.content === undefined ? null : raw.content;
  if (JSON.stringify([canvasData, content]).length > MAX_OBJECT_JSON_CHARS) return { ok: false, detail: INVALID };
  return {
    ok: true,
    value: {
      boardId: board.value,
      object: {
        id: objectId,
        kind: raw.kind,
        resourceType: resourceType.value,
        resourceId: resourceId.value,
        resourceRevision: resourceRevision.value,
        canvasData,
        content,
        ...(raw.roomSchema !== undefined ? { roomSchema: raw.roomSchema } : {}),
      },
    },
  };
}

/** What the mapping's hash is taken over: the object as it will be stored. */
function canonical({ boardId, object }: ObjectFields) {
  return {
    boardId,
    kind: object.kind,
    resourceType: object.resourceType ?? null,
    resourceId: object.resourceId ?? null,
    resourceRevision: object.resourceRevision ?? null,
    canvasData: object.canvasData,
    content: object.content ?? null,
  };
}

/** Apply one already-validated object mutation inside the push's unit of work. */
export const importSyncedCanvasObject = createBoardChildImporter<ObjectFields>({
  entityType: 'canvas-object',
  source: SOURCE,
  invalidCode: INVALID,
  operations: { create: 'createObject', update: 'updateObject', remove: 'deleteObject' },
  parse: readObject,
  canonical,
  rowId: ({ object }) => object.id,
  async read(db, { session, userId, ctx, mapping }, { object }) {
    const denied = await validateResourceAccess(db, [object], session.tenantId, session.segmentId, userId);
    if (denied) return rejected('canvas_resource_denied');
    const exists = (await objectsOnBoard(db, session.id, [object.id])).has(object.id);
    if (mapping && !exists) return conflict(mapping, 'canvas_object_deleted_remotely');
    if (exists) return refuseHeldObject(db, ctx, session.id, object.id, object);
    return await countBoardObjects(db, session.id) >= MAX_CREATION_OBJECTS ? rejected('canvas_object_limit') : null;
  },
  async settle(db, { session }, fields) {
    const { object } = fields;
    if (object.kind !== 'room') return null;
    const stored = await storedObjectContent(db, session.id, object.id) ?? (await removedRoomsOf(db, session.id, [object]))[0]?.content;
    const content = contentKeepingStoredRoom(stored, object);
    return content && { fields: { ...fields, object: { ...object, content } }, detail: ROOM_KEPT_CODE };
  },
  upsert: {
    createdEvent: 'object.created',
    updatedEvent: 'object.updated',
    eventPayload: ({ object }) => ({ objectId: object.id }),
    eventObjectId: ({ object }) => object.id,
    statements: (db, { session, userId }, { object }) => [objectUpsertStatement(db, session.id, object, userId)],
  },
  remove: {
    boardOf: boardOfObject,
    refuse: (db, ctx, boardId, id) => refuseHeldObject(db, ctx, boardId, id, null),
    eventType: 'object.deleted',
    eventPayload: (id) => ({ objectId: id }),
    content: (editDb, session, id, now) => objectDeleteStatements(editDb, session.tenantId, session.id, id, now),
  },
});
