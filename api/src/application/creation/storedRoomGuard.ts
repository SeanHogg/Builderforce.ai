/**
 * The stored-room rule (`contentKeepingStoredRoom`) over a whole board write: which rooms keep their stored design, and how that is
 * reported. The graph executor (`commitBoardGraph`) applies it to every whole-graph write; the device sync applies the same contract
 * rule to its one object (`importSyncedCanvasObject`).
 *
 * A room that is not on the board can still be a stored one: an old client deletes the card, saves, and presses Undo. Its design is
 * then the one the board's history holds (`removedRoomsOf`).
 */
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { ROOM_DESIGN_MAX_SCHEMA_VERSION, contentKeepingStoredRoom } from '@builderforce/creation-canvas-contract';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionSnapshots } from '../../infrastructure/database/schema';
import type { GraphObjectInput } from './creationGraphWriter';

/** The code a sync receipt and a refused part carry when a room kept its stored design. */
export const ROOM_KEPT_CODE = 'canvas_room_needs_newer_client';

/** One part of a write that was not applied, in the shape the command batch already reports (`rejected`). */
export interface RefusedRoom {
  objectId: string;
  code: typeof ROOM_KEPT_CODE;
  error: string;
}

/** A write after the rule: the objects to store (no declaration left on them) and the rooms that kept their design. */
export interface KeptRooms {
  objects: GraphObjectInput[];
  refused: RefusedRoom[];
}

type StoredObjects = ReadonlyArray<{ id: string; content: unknown }>;
const keyOf = (id: string): string => id.toLowerCase();

export function keepStoredRooms(stored: StoredObjects, incoming: readonly GraphObjectInput[]): KeptRooms {
  const before = new Map(stored.map((object) => [keyOf(object.id), object.content]));
  const refused: RefusedRoom[] = [];
  const objects = incoming.map((object) => {
    const content = contentKeepingStoredRoom(before.get(keyOf(object.id)), object);
    // The declaration is about the write: it reaches neither the row nor the snapshot.
    const { roomSchema: _declared, ...row } = object;
    if (!content) return row;
    refused.push({
      objectId: object.id,
      code: ROOM_KEPT_CODE,
      error: 'The room design was kept: it has levels, layers or bindings this client cannot read. Update to change it.',
    });
    return { ...row, content };
  });
  return { objects, refused };
}

const declares = (object: GraphObjectInput): boolean => typeof object.roomSchema === 'number' && object.roomSchema >= ROOM_DESIGN_MAX_SCHEMA_VERSION;

/** What the board's history last held for each of these rooms, in one query. A room it never held is left out. */
export async function removedRoomsOf(db: Db, sessionId: string, rooms: readonly GraphObjectInput[]): Promise<StoredObjects> {
  const ids = rooms.filter((object) => object.kind === 'room' && !declares(object)).map((object) => keyOf(object.id));
  if (ids.length === 0) return [];
  const id = sql<string>`lower(entry ->> 'id')`;
  return db
    .selectDistinctOn([id], { id, content: sql<unknown>`entry -> 'content'` })
    .from(creationSessionSnapshots)
    .innerJoin(sql`jsonb_path_query(${creationSessionSnapshots.graph}, '$.objects[*]') as entry`, inArray(id, ids))
    .where(and(eq(creationSessionSnapshots.sessionId, sessionId), sql`entry ->> 'kind' = 'room'`))
    .orderBy(id, desc(creationSessionSnapshots.revision));
}

/** `keepStoredRooms` for a board's own write: an undeclared room that is not on the board is compared with the one in its history. */
export async function guardStoredRooms(db: Db, sessionId: string, stored: StoredObjects, incoming: readonly GraphObjectInput[]): Promise<KeptRooms> {
  const onBoard = new Set(stored.map((object) => keyOf(object.id)));
  const removed = await removedRoomsOf(db, sessionId, incoming.filter((object) => !onBoard.has(keyOf(object.id))));
  return keepStoredRooms([...stored, ...removed], incoming);
}

/** The refused rooms as parts of a command batch: each names the last command that wrote the room. */
export function refusedCommands(commands: ReadonlyArray<Record<string, unknown>>, refused: readonly RefusedRoom[]): Array<RefusedRoom & { index: number }> {
  return refused.map((room) => ({
    index: commands.map(({ type, objectId, id }) => type === 'graph.replace' || (objectId ?? id) === room.objectId).lastIndexOf(true),
    ...room,
  }));
}

const withoutDeclaration = <T>(value: T): T => {
  if (!value || typeof value !== 'object' || !('roomSchema' in value)) return value;
  const { roomSchema: _declared, ...rest } = value;
  return rest as T;
};

/** A command as the board's event keeps it: without the declarations, which are about the write. */
export function commandWithoutRoomSupport(command: Record<string, unknown>): Record<string, unknown> {
  const kept = withoutDeclaration(command);
  return Array.isArray(kept.objects) ? { ...kept, objects: kept.objects.map(withoutDeclaration) } : kept;
}

/** The rooms a canvas tool's answer says were kept (`rejected`). */
export function refusedRoomsIn(result: Record<string, unknown>): RefusedRoom[] {
  return Array.isArray(result.rejected) ? result.rejected as RefusedRoom[] : [];
}
