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
  CANVAS_ROOM_DESIGN_SCHEMA_VERSION, ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION, isRoomDesignReadOnly, moveRoomFurniture, roomPieceFootprint, updateRoomFloor,
  updateRoomFurniture, usesRoomStructure, type CanvasRoomDesign, type RoomFurnitureKind, type RoomFurnitureModel,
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
  model?: RoomFurnitureModel;
  yaw?: number;
  scale?: readonly [number, number, number];
}

/** The ONE footprint maths: half the piece's ground footprint along x and z once its yaw has turned it (metres). */
export function roomPieceExtent(item: RoomPieceShape): { x: number; z: number } {
  if (!item.kind) return { x: 0, z: 0 };
  const footprint = roomPieceFootprint({ kind: item.kind, model: item.model });
  const scale = item.scale ?? [1, 1, 1];
  const halfX = (footprint[0] * scale[0]) / 2;
  const halfZ = (footprint[2] * scale[2]) / 2;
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
 * The version a design is written at: 3 while it uses a building's structure (`usesRoomStructure`), else 2 while any piece stands
 * in the world, else 1 — a later version is only ever a design that needs it, so a room whose pieces all came back inside is the
 * plain `.room.json` every client reads. A design a newer client wrote keeps its version: that is what tells a host not to save it.
 */
export function settleRoomDesignVersion(design: CanvasRoomDesign): CanvasRoomDesign {
  if (isRoomDesignReadOnly(design)) return design;
  const plain = placesPiecesInWorld(design.schemaVersion) && design.furniture.some((item) => isWorldPiece(design, item))
    ? ROOM_DESIGN_WORLD_SCHEMA_VERSION
    : CANVAS_ROOM_DESIGN_SCHEMA_VERSION;
  const schemaVersion = usesRoomStructure(design) ? ROOM_DESIGN_STRUCTURE_SCHEMA_VERSION : plain;
  return schemaVersion === design.schemaVersion ? design : { ...design, schemaVersion };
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
  const outX = Math.abs(x) > halfW;
  const outZ = Math.abs(z) > halfD;
  // The centre is off the floor on at least one axis (a drop): push out along the one that needs the least move.
  if (outX || outZ) {
    if (outX && (!outZ || overlapX <= overlapZ)) return [Math.sign(x) * (halfW + extent.x), z];
    return [x, Math.sign(z) * (halfD + extent.z)];
  }
  // The centre is on the floor (a floor that grew under a piece standing outside): out through the nearer wall.
  return halfW - Math.abs(x) <= halfD - Math.abs(z)
    ? [(Math.sign(x) || 1) * (halfW + extent.x), z]
    : [x, (Math.sign(z) || 1) * (halfD + extent.z)];
}

/** A piece moved to (x, z) — clamped to the world's reach — if it then stands in the world, else null (it would cross a wall). */
function standingInWorld(design: CanvasRoomDesign, item: CanvasRoomDesign['furniture'][number], x: number, z: number): [number, number, number] | null {
  const reach = roomPieceReach(design.floor);
  const position: [number, number, number] = [clamp(x, reach.minX, reach.maxX), item.position[1], clamp(z, reach.minZ, reach.maxZ)];
  const asWorld = { schemaVersion: Math.max(design.schemaVersion, ROOM_DESIGN_WORLD_SCHEMA_VERSION), floor: design.floor };
  return roomPieceStanding(asWorld, { ...item, position }) === 'world' ? position : null;
}

/**
 * Put a piece down where a drag in the World left it — the World's ONE placement rule. A drop whose centre is on the room's floor
 * is the room's rule (`moveRoomFurniture`: a floor piece clamped inside the walls, a wall piece onto the nearest wall). Off the
 * floor the piece stands where it was dropped, pushed clear of the walls if its footprint still crosses one, clamped to the world's
 * reach, keeping its height and its turn. A drop that the reach would pull back through a wall (a big piece beside a big floor)
 * is refused: the design comes back unchanged. The design is version 2 while any piece stands in the world, and back to 1 once
 * none does (`settleRoomDesignVersion`). Total: an unknown id or a non-finite point returns the design unchanged.
 */
export function placeRoomFurnitureInWorld(design: CanvasRoomDesign, id: string, x: number, z: number): CanvasRoomDesign {
  const item = design.furniture.find((candidate) => candidate.id === id);
  if (!item || !Number.isFinite(x) || !Number.isFinite(z)) return design;
  // A nested piece belongs to its parent: the walls are its root's concern, not its own.
  if (item.parentId !== undefined) return moveRoomFurniture(design, id, x, z);
  if (isOnRoomFloor(design.floor, x, z)) return settleRoomDesignVersion(moveRoomFurniture(design, id, x, z));
  const [clearX, clearZ] = clearOfWalls(design.floor, roomPieceExtent(item), x, z);
  // Its own height: a wall piece dropped outside stands free at the height it hung, a floor piece stays on the ground.
  const position = standingInWorld(design, item, clearX, clearZ);
  if (!position) return design;
  const moved = updateRoomFurniture(design, id, { position });
  return settleRoomDesignVersion({ ...moved, schemaVersion: Math.max(moved.schemaVersion, ROOM_DESIGN_WORLD_SCHEMA_VERSION) });
}

/**
 * Resize the floor without walling anything in: every piece that stood in the world before still does after — pushed out through
 * the nearer wall if the floor grew under it. A resize that would leave such a piece crossing a wall (it cannot be pushed clear
 * inside the world's reach) is refused: the design comes back unchanged. A v1 design is `updateRoomFloor`, nothing more.
 */
export function resizeRoomFloorInWorld(design: CanvasRoomDesign, patch: Partial<CanvasRoomDesign['floor']>): CanvasRoomDesign {
  const next = updateRoomFloor(design, patch);
  if (!placesPiecesInWorld(design.schemaVersion)) return next;
  const furniture: Array<CanvasRoomDesign['furniture'][number]> = [];
  for (const item of next.furniture) {
    if (item.parentId !== undefined || !isWorldPiece(design, item) || isWorldPiece(next, item)) { furniture.push(item); continue; }
    const [x, z] = clearOfWalls(next.floor, roomPieceExtent(item), item.position[0], item.position[2]);
    const position = standingInWorld(next, item, x, z);
    if (!position) return design;
    furniture.push({ ...item, position });
  }
  return settleRoomDesignVersion({ ...next, furniture });
}
