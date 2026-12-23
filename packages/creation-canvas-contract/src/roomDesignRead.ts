/**
 * Reading a room design back from untrusted storage (`roomDesign` jsonb, a Brain patch, a marketplace snapshot, an uploaded
 * `.room.json`): the defensive reader, split out of `roomDesign.ts` (which keeps the document, the presets and the mutations).
 *
 * Version 1 (or no version) reads exactly as it always has: every piece clamped onto the floor. Version 2 (a design with a piece
 * standing outside the HQ room, `roomWorldPlacement.ts`) clamps pieces to the world's reach instead, and stays version 2.
 */

import {
  CANVAS_ROOM_DESIGN_SCHEMA_VERSION, ROOM_FURNITURE_KINDS, ROOM_FURNITURE_SPECS, ROOM_LAYOUT_CUSTOM,
  defaultCanvasRoomDesign, isRoomLayoutId, roomFurnitureModel, roomLayoutDesign, roomSafeUrl,
  type CanvasRoomDesign, type RoomFurniture, type RoomFurnitureKind,
} from './roomDesign.js';
import { ROOM_DESIGN_WORLD_SCHEMA_VERSION, isWorldPiece, placesPiecesInWorld, roomPieceReach } from './roomWorldPlacement.js';

export const MIN_FLOOR = 6;
export const MAX_FLOOR = 60;
const MIN_WALL = 2.4;
const MAX_WALL = 10;
const MIN_SCALE = 0.2;
const MAX_SCALE = 8;
/** More than this is not a room, it is a payload. */
export const MAX_FURNITURE = 400;
/** The biggest `.room.json` a host or the rail reads into memory (400 pieces are a few tens of KB; 1 MB is generous). */
export const ROOM_DESIGN_FILE_MAX_BYTES = 1_000_000;

function finite(value: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, n));
}

function color(value: unknown): string | undefined {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim() : undefined;
}

function isFurnitureKind(value: unknown): value is RoomFurnitureKind {
  return typeof value === 'string' && (ROOM_FURNITURE_KINDS as readonly string[]).includes(value);
}

/**
 * Read a design back from whatever a canvas object's `roomDesign` field actually
 * holds — untrusted at the type level (jsonb round-trip, a Brain-authored patch,
 * a marketplace snapshot from a stranger). Malformed pieces are dropped rather
 * than crashing the room; every other field clamps to something a person could
 * stand in. Not-a-design at all reads as the standup room.
 */
export function canvasRoomDesignFrom(value: unknown): CanvasRoomDesign {
  const fallback = defaultCanvasRoomDesign();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback;
  const raw = value as Record<string, unknown>;
  const floor = raw.floor && typeof raw.floor === 'object' ? raw.floor as Record<string, unknown> : {};
  const wall = raw.wall && typeof raw.wall === 'object' ? raw.wall as Record<string, unknown> : {};
  const width = finite(floor.width, fallback.floor.width, MIN_FLOOR, MAX_FLOOR);
  const depth = finite(floor.depth, fallback.floor.depth, MIN_FLOOR, MAX_FLOOR);
  // v1: onto the floor, as it always was. v2: anywhere in the world's reach.
  const inWorld = placesPiecesInWorld(raw.schemaVersion);
  const reach = inWorld ? roomPieceReach({ width, depth }) : { minX: -width / 2, maxX: width / 2, minZ: -depth / 2, maxZ: depth / 2 };

  const furniture = Array.isArray(raw.furniture) ? raw.furniture.slice(0, MAX_FURNITURE).flatMap((entry, index): RoomFurniture[] => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
    const item = entry as Record<string, unknown>;
    if (!isFurnitureKind(item.kind)) return [];
    const kind = item.kind;
    const spec = ROOM_FURNITURE_SPECS[kind];
    const p = Array.isArray(item.position) ? item.position : [];
    const s = Array.isArray(item.scale) ? item.scale : [];
    const tint = color(item.color);
    const imageUrl = spec.takesImage ? roomSafeUrl(item.imageUrl) : undefined;
    const model = spec.takesModel ? roomFurnitureModel(item.model) : undefined;
    // An uploaded piece whose file is gone is an invisible collider — drop it.
    if (spec.takesModel && !model) return [];
    return [{
      id: typeof item.id === 'string' && item.id ? item.id : `${kind}-${index}`,
      kind,
      position: [
        finite(p[0], 0, reach.minX, reach.maxX),
        finite(p[1], 0, 0, MAX_WALL),
        finite(p[2], 0, reach.minZ, reach.maxZ),
      ],
      yaw: finite(item.yaw, 0, -Math.PI * 4, Math.PI * 4),
      scale: [finite(s[0], 1, MIN_SCALE, MAX_SCALE), finite(s[1], 1, MIN_SCALE, MAX_SCALE), finite(s[2], 1, MIN_SCALE, MAX_SCALE)],
      ...(tint ? { color: tint } : {}),
      ...(imageUrl ? { imageUrl } : {}),
      ...(model ? { model } : {}),
    }];
  }) : [];

  const floorColor = color(floor.color);
  const wallColor = color(wall.color);
  const sky = color(raw.sky);
  const layout = typeof raw.layout === 'string' && raw.layout ? raw.layout : ROOM_LAYOUT_CUSTOM;
  const read: CanvasRoomDesign = {
    schemaVersion: inWorld ? ROOM_DESIGN_WORLD_SCHEMA_VERSION : CANVAS_ROOM_DESIGN_SCHEMA_VERSION,
    layout: isRoomLayoutId(layout) || layout === ROOM_LAYOUT_CUSTOM ? layout : ROOM_LAYOUT_CUSTOM,
    floor: { width, depth, ...(floorColor ? { color: floorColor } : {}) },
    wall: { height: finite(wall.height, fallback.wall.height, MIN_WALL, MAX_WALL), ...(wallColor ? { color: wallColor } : {}) },
    ...(sky ? { sky } : {}),
    furniture,
  };
  // v2 only while a piece stands outside HQ: a v2 design with none is read again as v1 (every piece onto the floor), so every
  // reader, writer and the API's seed hold the same rule. A v1 design never reaches this branch.
  if (inWorld && !furniture.some((item) => isWorldPiece(read, item))) {
    return canvasRoomDesignFrom({ ...read, schemaVersion: CANVAS_ROOM_DESIGN_SCHEMA_VERSION });
  }
  return read;
}

/**
 * THE ONE answer to "is this a room design?" — for a create-session body, a `.room.json` a host opened or a webview sent, and an
 * uploaded file: an object (not an array) with a `furniture` array. `{}` is not a room, so it never seeds a sale or a file.
 */
export function isRoomDesignDocument(value: unknown): value is Record<string, unknown> & { furniture: unknown[] } {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Array.isArray((value as { furniture?: unknown }).furniture);
}

/**
 * The design a `room` OBJECT carries, from its two authorable fields.
 *
 * `roomDesign` is the whole document when a person or Brain has edited one;
 * `roomLayout` alone names a preset — which is all Brain needs to say to turn the
 * room into a kitchen, and all a card needs to hold to be a room at all. A room
 * with neither is the standup room, deliberately: that is what every session had
 * before rooms could be designed, and a title-only room card is not an empty shell.
 */
export function roomDesignOf(data: { roomDesign?: unknown; roomLayout?: unknown }): CanvasRoomDesign {
  if (data.roomDesign && typeof data.roomDesign === 'object') return canvasRoomDesignFrom(data.roomDesign);
  return roomLayoutDesign(data.roomLayout);
}
