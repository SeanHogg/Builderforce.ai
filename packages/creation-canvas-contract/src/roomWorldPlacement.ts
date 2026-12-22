/**
 * Pieces that stand ANYWHERE IN THE WORLD, not only inside the HQ room (agent-world mockup M:773: "Pieces can stand anywhere in the
 * world, not only in HQ. The file format is unchanged.").
 *
 * ── THE FRAME ───────────────────────────────────────────────────────────────
 * A room design's coordinates are the room's own, centred on its floor (metres). The World stands the HQ room at its centre, so
 * that frame IS the world's ground frame in design units: a piece at x = 20 stands 20 units east of HQ's centre, outside its walls.
 * Nothing new is stored: a piece outside the room is the same `RoomFurniture` with a position past the floor's edge.
 *
 * ── WHY A SCHEMA VERSION, WHEN NO FIELD CHANGED ──────────────────────────────
 * The shape is unchanged, but what a position MEANS widened: a v1 reader (`canvasRoomDesignFrom` before this, still deployed in
 * older clients) clamps every piece onto the floor. So a design with a piece outside is written as version 2, and the reader keeps
 * the v1 rule for a v1 document byte for byte: a stored v1 design (or one with no version) reads exactly as it always did, and an
 * old client handed a v2 file pulls the outside pieces onto the floor instead of failing. A design that never puts a piece outside
 * stays version 1, so every room that does not use this is the same `.room.json` it was.
 */

import {
  CANVAS_ROOM_DESIGN_SCHEMA_VERSION, ROOM_FURNITURE_SPECS, moveRoomFurniture, updateRoomFurniture, type CanvasRoomDesign, type RoomFurnitureKind,
} from './roomDesign.js';

/** The version a design is written at once a piece stands outside its floor. v1 documents keep the floor clamp. */
export const ROOM_DESIGN_WORLD_SCHEMA_VERSION = 2;

/** How far from the world's centre a piece may stand (design units, the mockup's ground: M:3090 `clamp(-45, 45)` / `clamp(-40, 35)`). */
export const ROOM_WORLD_REACH = { minX: -45, maxX: 45, minZ: -40, maxZ: 35 } as const;

export interface RoomPieceReach { minX: number; maxX: number; minZ: number; maxZ: number }

/** Whether a document's version lets its pieces stand outside the floor (v2 and later). Absent or v1 ⇒ false. */
export function placesPiecesInWorld(schemaVersion: unknown): boolean {
  return typeof schemaVersion === 'number' && Number.isFinite(schemaVersion) && schemaVersion >= ROOM_DESIGN_WORLD_SCHEMA_VERSION;
}

/** The ground a v2 design's pieces may stand on: the world's reach, never narrower than the room's own floor. */
export function roomPieceReach(floor: Pick<CanvasRoomDesign['floor'], 'width' | 'depth'>): RoomPieceReach {
  return {
    minX: Math.min(ROOM_WORLD_REACH.minX, -floor.width / 2),
    maxX: Math.max(ROOM_WORLD_REACH.maxX, floor.width / 2),
    minZ: Math.min(ROOM_WORLD_REACH.minZ, -floor.depth / 2),
    maxZ: Math.max(ROOM_WORLD_REACH.maxZ, floor.depth / 2),
  };
}

/** Whether a ground point (room frame) is on the room's floor, edges included. */
export function isOnRoomFloor(floor: Pick<CanvasRoomDesign['floor'], 'width' | 'depth'>, x: number, z: number): boolean {
  return Math.abs(x) <= floor.width / 2 && Math.abs(z) <= floor.depth / 2;
}

/** A piece as the placement maths needs it. Without a kind (a bare point) its footprint is nothing. */
export interface RoomPieceShape {
  position: readonly [number, number, number];
  kind?: RoomFurnitureKind;
  yaw?: number;
  scale?: readonly [number, number, number];
}

/** The ONE footprint maths: half the piece's ground footprint along x and z once its yaw has turned it (metres). */
export function roomPieceExtent(item: RoomPieceShape): { x: number; z: number } {
  if (!item.kind) return { x: 0, z: 0 };
  const spec = ROOM_FURNITURE_SPECS[item.kind];
  const scale = item.scale ?? [1, 1, 1];
  const halfX = (spec.footprint[0] * scale[0]) / 2;
  const halfZ = (spec.footprint[2] * scale[2]) / 2;
  const cos = Math.abs(Math.cos(item.yaw ?? 0));
  const sin = Math.abs(Math.sin(item.yaw ?? 0));
  return { x: cos * halfX + sin * halfZ, z: sin * halfX + cos * halfZ };
}

/** How much a footprint may poke past a wall before it counts (rounding, not design). */
const WALL_TOLERANCE = 0.01;

/**
 * Where a piece stands against the room's walls:
 *  - `floor`: its whole turned footprint is on the floor;
 *  - `world`: a v2 design's piece whose whole footprint is OUTSIDE the floor — standing in the world on purpose;
 *  - `through-wall`: anything else — a footprint that crosses a wall (a defect, whatever the version).
 */
export function roomPieceStanding(design: Pick<CanvasRoomDesign, 'schemaVersion' | 'floor'>, item: RoomPieceShape): 'floor' | 'world' | 'through-wall' {
  const extent = roomPieceExtent(item);
  const [x, , z] = item.position;
  const halfW = design.floor.width / 2;
  const halfD = design.floor.depth / 2;
  if (Math.abs(x) + extent.x <= halfW + WALL_TOLERANCE && Math.abs(z) + extent.z <= halfD + WALL_TOLERANCE) return 'floor';
  const clear = x - extent.x >= halfW - WALL_TOLERANCE || x + extent.x <= -halfW + WALL_TOLERANCE
    || z - extent.z >= halfD - WALL_TOLERANCE || z + extent.z <= -halfD + WALL_TOLERANCE;
  return clear && placesPiecesInWorld(design.schemaVersion) ? 'world' : 'through-wall';
}

/** A piece that stands in the world, outside the room on purpose (`roomPieceStanding` = `world`). Never a piece through a wall. */
export function isWorldPiece(design: Pick<CanvasRoomDesign, 'schemaVersion' | 'floor'>, item: RoomPieceShape): boolean {
  return roomPieceStanding(design, item) === 'world';
}

/**
 * The version a design is written at: 2 while any piece stands in the world, back to 1 once none does — v2 is only ever a design
 * that needs it, so a room whose pieces all came back inside is the plain `.room.json` every client reads.
 */
export function settleRoomDesignVersion(design: CanvasRoomDesign): CanvasRoomDesign {
  if (!placesPiecesInWorld(design.schemaVersion)) return design;
  return design.furniture.some((item) => isWorldPiece(design, item)) ? design : { ...design, schemaVersion: CANVAS_ROOM_DESIGN_SCHEMA_VERSION };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * A point off the floor moved, along the axis it pokes in least, until the piece's whole footprint is clear of the walls (a drop
 * that straddles a wall lands outside it, never through it).
 */
function clearOfWalls(floor: Pick<CanvasRoomDesign['floor'], 'width' | 'depth'>, extent: { x: number; z: number }, x: number, z: number): [number, number] {
  const halfW = floor.width / 2;
  const halfD = floor.depth / 2;
  const overlapX = halfW + extent.x - Math.abs(x);
  const overlapZ = halfD + extent.z - Math.abs(z);
  if (overlapX <= 0 || overlapZ <= 0) return [x, z];
  // The centre is off the floor on at least one axis (the caller's case): push out along the one that needs the least move.
  const outX = Math.abs(x) > halfW;
  const outZ = Math.abs(z) > halfD;
  if (outX && (!outZ || overlapX <= overlapZ)) return [Math.sign(x) * (halfW + extent.x), z];
  return [x, Math.sign(z) * (halfD + extent.z)];
}

/**
 * Put a piece down where a drag in the World left it — the World's ONE placement rule. A drop whose centre is on the room's floor
 * is the room's rule (`moveRoomFurniture`: a floor piece clamped inside the walls, a wall piece onto the nearest wall). Off the
 * floor the piece stands where it was dropped, pushed clear of the walls if its footprint still crosses one, clamped to the world's
 * reach, keeping its height and its turn. The design is version 2 while any piece stands in the world, and back to 1 once none
 * does (`settleRoomDesignVersion`). Total: an unknown id or a non-finite point returns the design unchanged.
 */
export function placeRoomFurnitureInWorld(design: CanvasRoomDesign, id: string, x: number, z: number): CanvasRoomDesign {
  const item = design.furniture.find((candidate) => candidate.id === id);
  if (!item || !Number.isFinite(x) || !Number.isFinite(z)) return design;
  if (isOnRoomFloor(design.floor, x, z)) return settleRoomDesignVersion(moveRoomFurniture(design, id, x, z));
  const reach = roomPieceReach(design.floor);
  const [clearX, clearZ] = clearOfWalls(design.floor, roomPieceExtent(item), x, z);
  // Its own height: a wall piece dropped outside stands free at the height it hung, a floor piece stays on the ground.
  const moved = updateRoomFurniture(design, id, { position: [clamp(clearX, reach.minX, reach.maxX), item.position[1], clamp(clearZ, reach.minZ, reach.maxZ)] });
  return settleRoomDesignVersion({ ...moved, schemaVersion: Math.max(moved.schemaVersion, ROOM_DESIGN_WORLD_SCHEMA_VERSION) });
}
