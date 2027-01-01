/**
 * KEEPING A STORED ROOM FROM A CLIENT THAT CANNOT READ ALL OF IT.
 *
 * A client released before schema 3 reads a building as a version 2 room, drops its levels, layers, nesting and bindings, and writes
 * version 2 back. Going down a version is also what a current client does when the last level is removed, so the version alone
 * cannot tell the two apart. The write has to say it: `roomSchema`, the newest version its writer reads in full.
 *
 * The declaration travels on the OBJECT, not on the request: a device can send, after an update, an edit the old code queued.
 */

import { ROOM_DESIGN_MAX_SCHEMA_VERSION, ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION } from './roomStructure.js';

/** An object as a client sends it. `roomSchema` is about the write and is never stored. */
export interface RoomObjectWrite {
  kind: string;
  content?: unknown;
  roomSchema?: unknown;
}

const recordOf = (value: unknown): Record<string, unknown> =>
  (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});

const versionOf = (content: unknown): number => {
  const version = recordOf(recordOf(content).roomDesign).schemaVersion;
  return typeof version === 'number' ? version : 0;
};

/** `object` as a client that reads every version this code knows sends it. Anything but a room is returned as it is. */
export function declareRoomSupport<T extends { kind: string }>(object: T): T & { roomSchema?: number } {
  return object.kind === 'room' ? { ...object, roomSchema: ROOM_DESIGN_MAX_SCHEMA_VERSION } : object;
}

/**
 * The content to store when `write` would replace the `stored` room with a lower version its writer did not choose: the writer's
 * other fields, with the stored design. Null when the write stands as it is.
 */
export function contentKeepingStoredRoom(stored: unknown, write: RoomObjectWrite): Record<string, unknown> | null {
  const storedVersion = versionOf(stored);
  if (write.kind !== 'room' || storedVersion < ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION || versionOf(write.content) >= storedVersion) return null;
  if (typeof write.roomSchema === 'number' && write.roomSchema >= storedVersion) return null;
  const { roomDesign, roomLayout } = recordOf(stored);
  const { roomLayout: _layout, ...rest } = recordOf(write.content);
  return { ...rest, roomDesign, ...(roomLayout !== undefined ? { roomLayout } : {}) };
}
