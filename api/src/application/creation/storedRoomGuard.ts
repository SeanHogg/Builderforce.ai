/**
 * The stored-room rule (`contentKeepingStoredRoom`) over a whole board write: which rooms keep their stored design, and how that is
 * reported. The graph executor (`commitBoardGraph`) applies it to every whole-graph write; the device sync applies the same contract
 * rule to its one object (`importSyncedCanvasObject`).
 */
import { contentKeepingStoredRoom } from '@builderforce/creation-canvas-contract';
import type { GraphObjectInput } from './creationGraphWriter';

/** The code a sync receipt and a refused part carry when a room kept its stored design. */
export const ROOM_KEPT_CODE = 'canvas_room_needs_newer_client';

/** One part of a write that was not applied, in the shape the command batch already reports (`rejected`). */
export interface RefusedRoom {
  objectId: string;
  code: typeof ROOM_KEPT_CODE;
  error: string;
}

export function keepStoredRooms(
  stored: ReadonlyArray<{ id: string; content: unknown }>,
  incoming: readonly GraphObjectInput[],
): { objects: GraphObjectInput[]; refused: RefusedRoom[] } {
  const before = new Map(stored.map((object) => [object.id, object.content]));
  const refused: RefusedRoom[] = [];
  const objects = incoming.map((object) => {
    const content = contentKeepingStoredRoom(before.get(object.id), object);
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
