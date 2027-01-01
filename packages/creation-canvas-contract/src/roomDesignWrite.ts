/**
 * KEEPING A STORED ROOM FROM A CLIENT THAT CANNOT READ ALL OF IT.
 *
 * A client released before schema 3 reads a building as a version 2 room, drops its levels, layers, nesting and bindings, and writes
 * version 2 back. Going down a version is also what a current client does when the last level is removed, so the version alone
 * cannot tell the two apart. The write has to say it: `roomSchema`, the newest version that whoever made its design reads in full.
 *
 * The declaration travels on the OBJECT, not on the request: a device can send, after an update, an edit the old code queued.
 */

import { canvasRoomDesignFrom } from './roomDesignRead.js';
import type { RoomFurniture } from './roomDocument.js';
import { ROOM_DESIGN_MAX_SCHEMA_VERSION, ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION } from './roomStructure.js';

/** An object as a client sends it. `roomSchema` is about the write and is never stored. */
export interface RoomObjectWrite {
  kind: string;
  content?: unknown;
  roomSchema?: unknown;
}

const recordOf = (value: unknown): Record<string, unknown> =>
  (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});

/** `object` as a client that reads every version this code knows sends it. Anything but a room is returned as it is. */
export function declareRoomSupport<T extends { kind: string }>(object: T): T & { roomSchema?: number } {
  return object.kind === 'room' ? { ...object, roomSchema: ROOM_DESIGN_MAX_SCHEMA_VERSION } : object;
}

/** Whether `kept` has an entry that `next` no longer has. */
const loses = (kept: ReadonlyArray<{ id: string }> = [], next: ReadonlyArray<{ id: string }> = []): boolean => {
  const left = new Set(next.map((entry) => entry.id));
  return kept.some((entry) => !left.has(entry.id));
};

type Linked = Pick<RoomFurniture, 'id' | 'levelId' | 'layerId' | 'parentId' | 'modelId' | 'binding'>;

/**
 * Whether a piece in both lists lost one of its links: its binding, layer or model, its parent while that parent is still there, or
 * its level while it is not nested (a nested piece is on its root's level). Taking a piece out is no such loss.
 */
const unlinks = (kept: readonly Linked[], next: readonly Linked[]): boolean => {
  const now = new Map(next.map((piece) => [piece.id, piece]));
  return kept.some((was) => {
    const piece = now.get(was.id);
    if (!piece) return false;
    const lost = (link: Exclude<keyof Linked, 'id'>): boolean => was[link] !== undefined && piece[link] === undefined;
    return lost('binding') || lost('layerId') || lost('modelId')
      || (lost('parentId') && now.has(was.parentId!))
      || (lost('levelId') && piece.parentId === undefined);
  });
};

/**
 * The content to store when `write` would take from the `stored` room what its writer did not say it can read: the writer's other
 * fields, with the stored design. Null when the write stands as it is. Both versions are the ones the designs really need, not the
 * number they carry: a write can keep `schemaVersion: 3` and leave the levels out.
 */
export function contentKeepingStoredRoom(stored: unknown, write: RoomObjectWrite): Record<string, unknown> | null {
  const { roomDesign, roomLayout } = recordOf(stored);
  const claimed = recordOf(roomDesign).schemaVersion;
  if (write.kind !== 'room' || typeof claimed !== 'number' || claimed < ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION) return null;
  const before = canvasRoomDesignFrom(roomDesign);
  if (before.schemaVersion < ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION) return null;
  if (typeof write.roomSchema === 'number' && write.roomSchema >= before.schemaVersion) return null;
  const { roomLayout: _layout, ...rest } = recordOf(write.content);
  const after = canvasRoomDesignFrom(rest.roomDesign);
  const whole = !loses(before.levels, after.levels) && !loses(before.layers, after.layers) && !unlinks(before.furniture, after.furniture);
  if (after.schemaVersion >= before.schemaVersion && whole) return null;
  return { ...rest, roomDesign, ...(roomLayout !== undefined ? { roomLayout } : {}) };
}
