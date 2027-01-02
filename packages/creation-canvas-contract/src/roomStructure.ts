/**
 * THE STRUCTURE OF A ROOM DESIGN (schema 3): a building has levels, its pieces sit on layers, and a piece can be nested in another.
 * This module only READS a design: which version it needs, where a nested piece really stands, what a layer hides. The edits are
 * `roomStructureEdit.ts`, the defensive reader is `roomStructureRead.ts`.
 *
 * ── THE FRAME ───────────────────────────────────────────────────────────────
 * A piece without a parent is measured from its level's floor (the ground without one). A nested piece is measured from its parent,
 * in the parent's own turned frame, so moving or turning a desk carries the lamp on it. A parent's scale is the size of its own
 * shape and is not passed down: a stretched desk does not stretch its lamp. A nested piece is always on its root's level.
 *
 * ── WHO WRITES SCHEMA 3 ──────────────────────────────────────────────────────
 * Only a design that uses any of this. Every other room stays the version 1 or 2 file it was, so older clients keep reading it.
 */

import type { CanvasRoomDesign, RoomFurniture } from './roomDocument.js';
import type { RoomLayer, RoomLevel } from './roomStructureTypes.js';

/** The version a design is written at once it uses levels, layers, nesting, bindings or building-sized measures. */
export const ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION = 3;
/** The newest version this code understands. */
export const ROOM_DESIGN_MAX_SCHEMA_VERSION = ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION;

export interface RoomLimits {
  /** Metres above (or below) the floor a piece stands on. */
  minElevation: number;
  maxElevation: number;
  minScale: number;
  maxScale: number;
}

/** What a version 1 or 2 piece may measure. Kept byte for byte: an old file must read as it always did. */
export const ROOM_PIECE_LIMITS: RoomLimits = { minElevation: 0, maxElevation: 10, minScale: 0.2, maxScale: 8 };
/** What a piece of a building may measure. */
export const ROOM_STRUCTURE_LIMITS: RoomLimits = { minElevation: -100, maxElevation: 300, minScale: 0.01, maxScale: 100 };
/** How far a nested piece may stand from its parent, along each axis (metres). */
export const ROOM_NESTED_REACH = 300;
/** Where a level's floor may be (metres from the ground), and how high a storey may be. */
export const ROOM_LEVEL_LIMITS = { minElevation: -100, maxElevation: 1_000, minHeight: 1, maxHeight: 100 } as const;
export const MAX_ROOM_LEVELS = 64;
export const MAX_ROOM_LAYERS = 64;
/** How many pieces deep a nested piece may be: a root is 0. */
export const MAX_ROOM_NESTING_DEPTH = 8;

const AROUND_OFFICE = 'world:';
/** The id of a piece or a model that an exported World puts around the office. No piece of a design has such an id. */
export const aroundOfficeId = (part: string): string => `${AROUND_OFFICE}${part}`;
export const isAroundOffice = (id: string): boolean => id.startsWith(AROUND_OFFICE);

/** Whether a stored version is newer than this code. Such a design may be shown, never written back: its new fields were not read. */
export function isNewerRoomDesign(schemaVersion: unknown): boolean {
  return typeof schemaVersion === 'number' && schemaVersion > ROOM_DESIGN_MAX_SCHEMA_VERSION;
}

/** Whether this design must be kept as it is (a newer client wrote it). Every host checks this before it saves. */
export const isRoomDesignReadOnly = (design: Pick<CanvasRoomDesign, 'schemaVersion'>): boolean => isNewerRoomDesign(design.schemaVersion);

const STRUCTURE_FIELDS = ['levelId', 'layerId', 'parentId', 'modelId', 'binding'] as const satisfies ReadonlyArray<keyof RoomFurniture>;

function outsidePieceLimits(item: RoomFurniture): boolean {
  const { minElevation, maxElevation, minScale, maxScale } = ROOM_PIECE_LIMITS;
  return item.position[1] < minElevation || item.position[1] > maxElevation || item.scale.some((side) => side < minScale || side > maxScale);
}

/** Whether a design says something a version 1 or 2 reader would lose. */
export function usesRoomStructure(design: Pick<CanvasRoomDesign, 'furniture' | 'levels' | 'layers'>): boolean {
  return !!design.levels?.length || !!design.layers?.length
    || design.furniture.some((item) => STRUCTURE_FIELDS.some((field) => item[field] !== undefined) || item.model?.size !== undefined || outsidePieceLimits(item));
}

// ─── Nesting ─────────────────────────────────────────────────────────────────

type Pieces = readonly Pick<RoomFurniture, 'id' | 'parentId'>[];

export type RoomNestingProblem = 'unknown-parent' | 'cycle' | 'too-deep';

const byId = <T extends { id: string }>(items: readonly T[]): Map<string, T> => {
  const index = new Map<string, T>();
  for (const item of items) if (!index.has(item.id)) index.set(item.id, item);
  return index;
};

/** The pieces a piece is nested in, nearest first. Stops at an unknown parent, a cycle or the depth limit, and says which. */
function ancestors<T extends Pieces[number]>(index: ReadonlyMap<string, T>, item: T): { chain: T[]; problem: RoomNestingProblem | null } {
  const chain: T[] = [];
  const seen = new Set([item.id]);
  for (let parentId = item.parentId; parentId !== undefined;) {
    if (seen.has(parentId)) return { chain, problem: 'cycle' };
    const parent = index.get(parentId);
    if (!parent) return { chain, problem: 'unknown-parent' };
    if (chain.length === MAX_ROOM_NESTING_DEPTH) return { chain, problem: 'too-deep' };
    seen.add(parentId);
    chain.push(parent);
    parentId = parent.parentId;
  }
  return { chain, problem: null };
}

/** What is wrong with each badly nested piece, by id. Empty when every parent exists and every chain ends. */
export function roomNestingProblems(pieces: Pieces): Map<string, RoomNestingProblem> {
  const index = byId(pieces);
  const problems = new Map<string, RoomNestingProblem>();
  for (const item of pieces) {
    const { problem } = ancestors(index, item);
    if (problem) problems.set(item.id, problem);
  }
  return problems;
}

/** The piece that stands on the floor at the bottom of `id`'s chain: itself when it is not nested. Null for an unknown id. */
export function roomPieceRoot(design: Pick<CanvasRoomDesign, 'furniture'>, id: string): RoomFurniture | null {
  const index = byId(design.furniture);
  const item = index.get(id);
  return item ? ancestors(index, item).chain.at(-1) ?? item : null;
}

/** The pieces nested directly in `id`. */
export function roomPieceChildren(design: Pick<CanvasRoomDesign, 'furniture'>, id: string): RoomFurniture[] {
  return design.furniture.filter((item) => item.parentId === id);
}

/** `id` and every piece nested in it, at any depth. */
export function roomPieceFamily(design: { furniture: Pieces }, id: string): Set<string> {
  const family = new Set([id]);
  for (let size = 0; size !== family.size;) {
    size = family.size;
    for (const item of design.furniture) if (item.parentId !== undefined && family.has(item.parentId)) family.add(item.id);
  }
  return family;
}

// ─── Where a piece really stands ─────────────────────────────────────────────

/** A place and a heading in the room's frame. */
export interface RoomPieceTransform {
  position: [number, number, number];
  yaw: number;
}

/** A point given in `parent`'s frame, in the frame `parent` itself is given in. */
export function roomPointFrom(parent: RoomPieceTransform, [x, y, z]: readonly [number, number, number]): [number, number, number] {
  const cos = Math.cos(parent.yaw);
  const sin = Math.sin(parent.yaw);
  return [parent.position[0] + x * cos + z * sin, parent.position[1] + y, parent.position[2] - x * sin + z * cos];
}

/** The inverse of {@link roomPointFrom}. */
export function roomPointInto(parent: RoomPieceTransform, [x, y, z]: readonly [number, number, number]): [number, number, number] {
  const cos = Math.cos(parent.yaw);
  const sin = Math.sin(parent.yaw);
  const dx = x - parent.position[0];
  const dz = z - parent.position[2];
  return [dx * cos - dz * sin, y - parent.position[1], dx * sin + dz * cos];
}

type Levels = ReadonlyMap<string, RoomLevel>;

function transformOf(index: ReadonlyMap<string, RoomFurniture>, levels: Levels, item: RoomFurniture): RoomPieceTransform {
  // A root with an unknown parent is measured as a root: the reader never leaves one, an edit in flight might.
  const { chain } = ancestors(index, item);
  const root = chain.at(-1) ?? item;
  let at: RoomPieceTransform = { position: [0, levels.get(root.levelId ?? '')?.elevation ?? 0, 0], yaw: 0 };
  for (const piece of [...chain].reverse().concat(item)) at = { position: roomPointFrom(at, piece.position), yaw: at.yaw + piece.yaw };
  return at;
}

/** Where a piece stands in the room's frame, its level and its parents counted. Null for an unknown id. */
export function roomPieceWorldTransform(design: Pick<CanvasRoomDesign, 'furniture' | 'levels'>, id: string): RoomPieceTransform | null {
  const index = byId(design.furniture);
  const item = index.get(id);
  return item ? transformOf(index, byId(design.levels ?? []), item) : null;
}

/** Every piece with its position and heading in the room's frame: what a renderer, a collider or a seat reads. */
export function placedRoomFurniture(design: Pick<CanvasRoomDesign, 'furniture' | 'levels'>): readonly RoomFurniture[] {
  if (!design.furniture.some((item) => item.parentId !== undefined || item.levelId !== undefined)) return design.furniture;
  const index = byId(design.furniture);
  const levels = byId(design.levels ?? []);
  return design.furniture.map((item) => (item.parentId === undefined && item.levelId === undefined ? item : { ...item, ...transformOf(index, levels, item) }));
}

// ─── Levels and layers ───────────────────────────────────────────────────────

/** The pieces on a level (null: the ground), the ones nested in them included. */
export function roomLevelPieces(design: Pick<CanvasRoomDesign, 'furniture'>, levelId: string | null): RoomFurniture[] {
  const index = byId(design.furniture);
  return design.furniture.filter((item) => ((ancestors(index, item).chain.at(-1) ?? item).levelId ?? null) === levelId);
}

/** Pieces whose own layer, or the layer of a piece they are nested in, has `flag`. */
function onFlaggedLayer(design: Pick<CanvasRoomDesign, 'furniture' | 'layers'>, flagged: (layer: RoomLayer) => boolean): Set<string> {
  const layers = new Set((design.layers ?? []).filter(flagged).map((layer) => layer.id));
  const found = new Set<string>();
  if (layers.size === 0) return found;
  const index = byId(design.furniture);
  for (const item of design.furniture) {
    if ([item, ...ancestors(index, item).chain].some((piece) => piece.layerId !== undefined && layers.has(piece.layerId))) found.add(item.id);
  }
  return found;
}

/** The ids a hidden layer hides: its own pieces and everything nested in them. */
export const hiddenRoomPieces = (design: Pick<CanvasRoomDesign, 'furniture' | 'layers'>): Set<string> => onFlaggedLayer(design, (layer) => !layer.visible);

/** The ids a locked layer keeps in place. */
export const lockedRoomPieces = (design: Pick<CanvasRoomDesign, 'furniture' | 'layers'>): Set<string> => onFlaggedLayer(design, (layer) => layer.locked);

/** The pieces a person can see, placed in the room's frame. The design's own array when nothing is hidden, nested or lifted. */
export function visibleRoomFurniture(design: Pick<CanvasRoomDesign, 'furniture' | 'levels' | 'layers'>): readonly RoomFurniture[] {
  const placed = placedRoomFurniture(design);
  const hidden = hiddenRoomPieces(design);
  return hidden.size === 0 ? placed : placed.filter((item) => !hidden.has(item.id));
}
