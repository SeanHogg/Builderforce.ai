/**
 * THE SERVER'S FORM of a Canvas record — the ONE comparison of "this device's value" with "the server's value".
 *
 * The server stores what a device pushes in its own canonical shape (`api/.../importSyncedCanvas*`): an object carries
 * `resourceType` / `resourceId` / `resourceRevision` as null when the device left them out, and a board record keeps only
 * `title`, `mode` and `folder` (every other header field is the device's own). Compared field by field, the device's OWN push read
 * back looks like a different value — another writer's version of the object — when it is the very value this device
 * wrote. Every place that asks "is the server's value the one I hold?" asks it here, so an own echo is recognised the
 * same way by the read-in and by the conflict capture.
 */

import { givenBoardName } from '@builderforce/creation-canvas-contract';
import { CANVAS_BOARD, CANVAS_OBJECT, samePayload, type BoardPayload } from './boardRecords';

/** The object fields the server stores as null when a device leaves them out. */
const NULLABLE_OBJECT_FIELDS = ['resourceType', 'resourceId', 'resourceRevision'] as const;

/** The board fields the server holds (`importSyncedCanvasBoard`); every other header field is this device's own. */
const BOARD_SERVER_FIELDS = ['title', 'mode', 'folder'] as const;

/** The value the server holds for a board field the device left out. */
const BOARD_SERVER_DEFAULTS: Partial<Record<(typeof BOARD_SERVER_FIELDS)[number], unknown>> = { mode: 'chat' };

const isPlainObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/**
 * This device's board header with the server's value of every field the server holds ("Keep theirs"): every other field
 * (viewport, role, lineage, last reconciled revision) stays as this device has it. A server field the server's
 * value does not carry is left as this device has it.
 */
export function withServerBoardFields(local: BoardPayload, server: unknown): BoardPayload {
  if (!isPlainObject(server)) return local;
  const taken: BoardPayload = { ...local, ...Object.fromEntries(BOARD_SERVER_FIELDS.filter((field) => server[field] !== undefined).map((field) => [field, server[field]])) };
  // A board nobody named on the server has no name here either.
  if (server.title !== undefined && !givenBoardName(server.title)) delete taken.title;
  return taken;
}

/** A board's fields as the server holds them: what it fills in is filled in, and a default name is no name. */
function boardFormOf(payload: Record<string, unknown>): Record<string, unknown> {
  const fields = Object.fromEntries(BOARD_SERVER_FIELDS.map((field) => [field, payload[field] === undefined ? BOARD_SERVER_DEFAULTS[field] : payload[field]]));
  return { ...fields, title: givenBoardName(payload.title) };
}

/** A payload as the server holds it: the fields it fills in are filled in, the device-only fields are left out. */
export function serverFormOf(entityType: string, payload: unknown): unknown {
  if (!isPlainObject(payload)) return payload;
  if (entityType === CANVAS_BOARD) return boardFormOf(payload);
  if (entityType !== CANVAS_OBJECT) return payload;
  const form: Record<string, unknown> = { ...payload, canvasData: payload.canvasData ?? {}, content: payload.content ?? {} };
  for (const field of NULLABLE_OBJECT_FIELDS) form[field] = payload[field] ?? null;
  // An event's room declaration (`roomDeclaration.ts`) is about the write: no record holds it.
  delete form.roomSchema;
  return form;
}

/** Whether two payloads of one record are the same value once both are in the server's form (an own echo is). */
export function sameServerValue(entityType: string, a: unknown, b: unknown): boolean {
  if (samePayload(a, b)) return true;
  const [mine, theirs] = [serverFormOf(entityType, a), serverFormOf(entityType, b)];
  // A side that says nothing about the folder (a board never moved, an older server answer) differs from none.
  if (entityType === CANVAS_BOARD && isPlainObject(mine) && isPlainObject(theirs) && (mine.folder === undefined || theirs.folder === undefined)) {
    return samePayload({ ...mine, folder: null }, { ...theirs, folder: null });
  }
  return samePayload(mine, theirs);
}
