/**
 * Reading a room design back from untrusted storage (`roomDesign` jsonb, a Brain patch, a marketplace snapshot, an uploaded
 * `.room.json`): the defensive reader, split out of `roomDesign.ts` (which keeps the document, the presets and the mutations).
 *
 * Version 1 (or no version) reads exactly as it always has: every piece clamped onto the floor. Version 2 (a design with a piece
 * standing outside the HQ room, `roomWorldPlacement.ts`) clamps pieces to the world's reach instead, and stays version 2. Version 3
 * (`roomStructure.ts`) also reads levels, layers, nesting and bindings, with the wider limits of a building. A version this code does
 * not know is read as the newest it does, for showing only, and KEEPS its number: `isRoomDesignReadOnly` then stops every host from
 * writing back a design whose new fields were never read.
 */

import {
  CANVAS_ROOM_DESIGN_SCHEMA_VERSION, ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION, ROOM_FURNITURE_KINDS, ROOM_FURNITURE_SPECS, ROOM_LAYOUT_CUSTOM,
  ROOM_NESTED_REACH, ROOM_PIECE_LIMITS, ROOM_STRUCTURE_LIMITS,
  defaultCanvasRoomDesign, isNewerRoomDesign, isRoomLayoutId, roomFurnitureModel, roomLayoutDesign, roomSafeUrl, usesRoomStructure,
  type CanvasRoomDesign, type RoomFurniture, type RoomFurnitureKind, type RoomLimits,
} from './roomDesign.js';
import { roomLayersFrom, roomLevelsFrom, roomPieceBindingFrom, roomStructureId, withSoundRoomStructure } from './roomStructureRead.js';
import { ROOM_DESIGN_WORLD_SCHEMA_VERSION, isWorldPiece, placesPiecesInWorld, roomPieceReach, type RoomPieceReach } from './roomWorldPlacement.js';

export const MIN_FLOOR = 6;
export const MAX_FLOOR = 60;
const MIN_WALL = 2.4;
const MAX_WALL = 10;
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

/** A position clamped to where a piece may stand: its root's ground, or its parent's reach. */
function placedWithin(position: readonly unknown[], nested: boolean, reach: RoomPieceReach, limits: RoomLimits): [number, number, number] {
  const far = ROOM_NESTED_REACH;
  return nested
    ? [finite(position[0], 0, -far, far), finite(position[1], 0, -far, far), finite(position[2], 0, -far, far)]
    : [
        finite(position[0], 0, reach.minX, reach.maxX),
        finite(position[1], 0, limits.minElevation, limits.maxElevation),
        finite(position[2], 0, reach.minZ, reach.maxZ),
      ];
}

/** What only a schema 3 piece says about itself, each field well formed or absent. */
function structureOf(item: Record<string, unknown>): Pick<RoomFurniture, 'levelId' | 'layerId' | 'parentId' | 'modelId' | 'binding'> {
  const levelId = roomStructureId(item.levelId);
  const layerId = roomStructureId(item.layerId);
  const parentId = roomStructureId(item.parentId);
  const modelId = roomStructureId(item.modelId);
  const binding = roomPieceBindingFrom(item.binding);
  return { ...(levelId ? { levelId } : {}), ...(layerId ? { layerId } : {}), ...(parentId ? { parentId } : {}), ...(modelId ? { modelId } : {}), ...(binding ? { binding } : {}) };
}

/** A nested object's fields; none when it is not one. */
const fieldsOf = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? value as Record<string, unknown> : {});

/** A colour field, present only when it is one. */
function tinted(value: unknown): { color?: string } {
  const tint = color(value);
  return tint ? { color: tint } : {};
}

const layoutFrom = (value: unknown): CanvasRoomDesign['layout'] => (typeof value === 'string' && isRoomLayoutId(value) ? value : ROOM_LAYOUT_CUSTOM);

/** Where a design's pieces may stand, how large they may be, and whether they carry a building's structure. */
interface PieceBounds { reach: RoomPieceReach; limits: RoomLimits; structured: boolean }

/** One stored piece, or null when it is none. */
function pieceFrom(entry: unknown, index: number, { reach, limits, structured }: PieceBounds): RoomFurniture | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const item = entry as Record<string, unknown>;
  if (!isFurnitureKind(item.kind)) return null;
  const kind = item.kind;
  const spec = ROOM_FURNITURE_SPECS[kind];
  const p = Array.isArray(item.position) ? item.position : [];
  const s = Array.isArray(item.scale) ? item.scale : [];
  const scaleOf = (side: unknown): number => finite(side, 1, limits.minScale, limits.maxScale);
  const imageUrl = spec.takesImage ? roomSafeUrl(item.imageUrl) : undefined;
  const model = spec.takesModel ? roomFurnitureModel(item.model) : undefined;
  // An uploaded piece whose file is gone is an invisible collider — drop it.
  if (spec.takesModel && !model) return null;
  const structure: ReturnType<typeof structureOf> = structured ? structureOf(item) : {};
  return {
    id: typeof item.id === 'string' && item.id ? item.id : `${kind}-${index}`,
    kind,
    position: placedWithin(p, structure.parentId !== undefined, reach, limits),
    yaw: finite(item.yaw, 0, -Math.PI * 4, Math.PI * 4),
    scale: [scaleOf(s[0]), scaleOf(s[1]), scaleOf(s[2])],
    ...tinted(item.color),
    ...(imageUrl ? { imageUrl } : {}),
    ...(model ? { model } : {}),
    ...structure,
  };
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
  const floor = fieldsOf(raw.floor);
  const wall = fieldsOf(raw.wall);
  const width = finite(floor.width, fallback.floor.width, MIN_FLOOR, MAX_FLOOR);
  const depth = finite(floor.depth, fallback.floor.depth, MIN_FLOOR, MAX_FLOOR);
  // v1: onto the floor, as it always was. v2: anywhere in the world's reach.
  const inWorld = placesPiecesInWorld(raw.schemaVersion);
  const reach = inWorld ? roomPieceReach({ width, depth }) : { minX: -width / 2, maxX: width / 2, minZ: -depth / 2, maxZ: depth / 2 };
  // v3 and newer: a building, with its structure and its wider limits.
  const structured = typeof raw.schemaVersion === 'number' && raw.schemaVersion >= ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION;
  const limits = structured ? ROOM_STRUCTURE_LIMITS : ROOM_PIECE_LIMITS;
  const entries: unknown[] = Array.isArray(raw.furniture) ? raw.furniture : [];
  const pieces = entries.slice(0, MAX_FURNITURE).flatMap((entry, index) => pieceFrom(entry, index, { reach, limits, structured }) ?? []);
  const levels = structured ? roomLevelsFrom(raw.levels) : [];
  const layers = structured ? roomLayersFrom(raw.layers) : [];
  const furniture = structured
    ? withSoundRoomStructure(pieces, levels, layers, (piece) => ({ ...piece, position: placedWithin(piece.position, false, reach, limits) }))
    : pieces;

  const sky = color(raw.sky);
  const read: CanvasRoomDesign = {
    schemaVersion: inWorld ? ROOM_DESIGN_WORLD_SCHEMA_VERSION : CANVAS_ROOM_DESIGN_SCHEMA_VERSION,
    ...(levels.length ? { levels } : {}),
    ...(layers.length ? { layers } : {}),
    layout: layoutFrom(raw.layout),
    floor: { width, depth, ...tinted(floor.color) },
    wall: { height: finite(wall.height, fallback.wall.height, MIN_WALL, MAX_WALL), ...tinted(wall.color) },
    ...(sky ? { sky } : {}),
    furniture,
  };
  if (isNewerRoomDesign(raw.schemaVersion)) return { ...read, schemaVersion: raw.schemaVersion as number };
  // v3 only while the design uses a building's structure.
  if (structured && usesRoomStructure(read)) return { ...read, schemaVersion: ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION };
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
