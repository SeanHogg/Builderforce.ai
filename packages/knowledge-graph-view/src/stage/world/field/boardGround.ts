/**
 * THE mapping between a board's stored pixels and the World's ground, both ways. A board keeps each object's top-left corner
 * and size in pixels; the World stands it at its centre, in design units, inside its session's area. It is one scale and one
 * origin for a session (`boardOriginIn`, `sessionGround.ts`): what moves on the board never moves the origin, so an object moved in
 * the World is where it was left. A World whose host has no session areas uses the field east of the HQ. Pure.
 */

import type { GroundRect } from '../../../viewSpec/worldEditing';

/** Design units per board pixel: a 260 × 180 card stands 3.1 × 2.2, the size of a card on the HQ's own board. */
export const GROUND_PER_PX = 0.012;
/** A board keeps whole pixels: nearer than this, design units, is the same place. */
export const SAME_PLACE = 0.03;
/** Where a board's (0, 0) lies, design units. */
export interface BoardOrigin { x: number; z: number }
/** The origin with no session areas: east of the plaza, clear of the HQ quarter and the place landmarks. */
export const FIELD_ORIGIN: Readonly<BoardOrigin> = { x: 50, z: -12 };
/** That field's west edge: a ground point left of it is the HQ quarter's, not the field's. */
export const FIELD_WEST = 45;

export interface BoardPoint { x: number; y: number }
export interface BoardRect extends BoardPoint { width: number; height: number }

export function boardToGround({ x, y }: BoardPoint, origin: BoardOrigin = FIELD_ORIGIN): { x: number; z: number } {
    return { x: origin.x + x * GROUND_PER_PX, z: origin.z + y * GROUND_PER_PX };
}

/** A stored coordinate is a whole number of hundredths of a pixel: the round trip gives back the number that was stored. */
const settle = (px: number): number => Math.round(px * 100) / 100 || 0;

export function groundToBoard({ x, z }: { x: number; z: number }, origin: BoardOrigin = FIELD_ORIGIN): BoardPoint {
    return { x: settle((x - origin.x) / GROUND_PER_PX), y: settle((z - origin.z) / GROUND_PER_PX) };
}

/** A board rectangle (top-left corner and size, px) as it stands on the ground (centre and size). */
export function boardRectToGround({ x, y, width, height }: BoardRect, origin: BoardOrigin = FIELD_ORIGIN): GroundRect {
    return { ...boardToGround({ x: x + width / 2, y: y + height / 2 }, origin), width: width * GROUND_PER_PX, depth: height * GROUND_PER_PX };
}

/** The stored top-left corner of an object of this pixel size whose centre stands at a ground point. */
export function groundCentreToBoard(centre: { x: number; z: number }, size: { width: number; height: number }, origin: BoardOrigin = FIELD_ORIGIN): BoardPoint {
    const at = groundToBoard(centre, origin);
    return { x: settle(at.x - size.width / 2), y: settle(at.y - size.height / 2) };
}

/** A ground length in board pixels (a resize). */
export function groundToBoardLength(length: number): number {
    return Math.round(length / GROUND_PER_PX);
}
