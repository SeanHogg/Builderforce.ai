/**
 * WHAT A ROOM READS OFF ITS DESIGN: where people sit, what things can rest on, where a walker comes in. Derived every time, never
 * stored (`roomDesign.ts` says why), and read from the pieces a person can see where they really stand (`visibleRoomFurniture`).
 */

import { ROOM_FURNITURE_SPECS, roomPieceFootprint, type CanvasRoomDesign } from './roomDocument.js';
import { roomPointFrom, visibleRoomFurniture } from './roomStructure.js';

/** One place a person sits: where, and which way they face. */
export interface RoomSeatSpot {
  position: [number, number, number];
  yaw: number;
}

/**
 * Every seat in the room, in furniture order — so the first person on the roster
 * takes the first chair the designer placed. Empty when nothing seats anyone,
 * which the room reads as "stand in a ring". A seat is as high as its piece: a chair
 * on the second floor seats somebody on the second floor.
 */
export function roomDesignSeats(design: CanvasRoomDesign): RoomSeatSpot[] {
  return visibleRoomFurniture(design).flatMap((item) => ROOM_FURNITURE_SPECS[item.kind].seats.map(([x, z]): RoomSeatSpot => ({
    position: roomPointFrom(item, [x * item.scale[0], 0, z * item.scale[2]]),
    yaw: item.yaw,
  })));
}

/** A rectangle (or disc) at a height, in plan: something the diorama can rest on. */
export interface RoomRestSurface {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
  yaw: number;
  height: number;
  round: boolean;
}

/**
 * The room's geometry, as the placement rules need it: how far the floor goes,
 * where the hanging wall is, and which surfaces things can rest on.
 */
export interface RoomGeometry {
  halfWidth: number;
  halfDepth: number;
  /** The back wall, on −Z — the one place a thing hangs rather than rests. */
  wallZ: number;
  wallHeight: number;
  rests: readonly RoomRestSurface[];
}

export function roomDesignGeometry(design: CanvasRoomDesign): RoomGeometry {
  const rests = visibleRoomFurniture(design).flatMap((item): RoomRestSurface[] => {
    const spec = ROOM_FURNITURE_SPECS[item.kind];
    if (!spec.rests) return [];
    const footprint = roomPieceFootprint(item);
    return [{
      x: item.position[0],
      z: item.position[2],
      halfX: (footprint[0] * item.scale[0]) / 2,
      halfZ: (footprint[2] * item.scale[2]) / 2,
      yaw: item.yaw,
      height: item.position[1] + footprint[1] * item.scale[1],
      round: !!spec.round,
    }];
  });
  return {
    halfWidth: design.floor.width / 2,
    halfDepth: design.floor.depth / 2,
    wallZ: -design.floor.depth / 2,
    wallHeight: design.wall.height,
    rests,
  };
}

/** The rest surface under a point on the floor plane, or null on bare floor. */
export function restSurfaceAt(geometry: RoomGeometry, x: number, z: number): RoomRestSurface | null {
  for (const rest of geometry.rests) {
    const dx = x - rest.x;
    const dz = z - rest.z;
    if (rest.round) {
      if (Math.hypot(dx, dz) <= Math.max(rest.halfX, rest.halfZ)) return rest;
      continue;
    }
    // Into the surface's own frame, then a box test.
    const cos = Math.cos(rest.yaw);
    const sin = Math.sin(rest.yaw);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= rest.halfX && Math.abs(lz) <= rest.halfZ) return rest;
  }
  return null;
}

/**
 * Where a walker enters the room: the front, in the middle, facing the room —
 * clear of the ring of chairs and of anything a preset stands there.
 *
 * Read from the FLOOR alone, deliberately: a walker is teleported whenever its spawn
 * changes, and a collaborator moving a chair must not send everybody back to the door.
 */
export function roomDesignSpawn(floor: CanvasRoomDesign['floor']): RoomSeatSpot {
  return { position: [0, 0, Math.max(1.5, floor.depth / 2 - 1.4)], yaw: 0 };
}

export interface RoomDesignSummary {
  pieces: number;
  seats: number;
  /** Floor area in square metres. */
  area: number;
}

export function roomDesignSummary(design: CanvasRoomDesign): RoomDesignSummary {
  return {
    pieces: design.furniture.length,
    seats: roomDesignSeats(design).length,
    area: design.floor.width * design.floor.depth,
  };
}
