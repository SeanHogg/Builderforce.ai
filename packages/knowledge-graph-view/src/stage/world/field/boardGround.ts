/**
 * THE mapping between a board's stored pixels and the World's ground, both ways. A board keeps each object's top-left corner
 * and size in pixels; the World stands it at its centre, in design units, on the field east of the HQ. It is one scale and one
 * fixed origin: it never depends on what is on the board, so an object moved in the World is where it was left after a reload,
 * for a second person, and on the board itself. Pure.
 */

import type { GroundRect } from '../../../viewSpec/worldEditing';

/** Design units per board pixel: a 260 × 180 card stands 3.1 × 2.2, the size of a card on the HQ's own board. */
export const GROUND_PER_PX = 0.012;
/** Where the board's (0, 0) lies, design units: east of the plaza, clear of the HQ quarter and the place landmarks. */
export const FIELD_ORIGIN = { x: 50, z: -12 } as const;
/** The field's west edge: a ground point left of it is the HQ quarter's, not the field's. */
export const FIELD_WEST = 45;

export interface BoardPoint { x: number; y: number }
export interface BoardRect extends BoardPoint { width: number; height: number }

export function boardToGround({ x, y }: BoardPoint): { x: number; z: number } {
    return { x: FIELD_ORIGIN.x + x * GROUND_PER_PX, z: FIELD_ORIGIN.z + y * GROUND_PER_PX };
}

/** A stored coordinate is a whole number of hundredths of a pixel: the round trip gives back the number that was stored. */
const settle = (px: number): number => Math.round(px * 100) / 100 || 0;

export function groundToBoard({ x, z }: { x: number; z: number }): BoardPoint {
    return { x: settle((x - FIELD_ORIGIN.x) / GROUND_PER_PX), y: settle((z - FIELD_ORIGIN.z) / GROUND_PER_PX) };
}

/** A board rectangle (top-left corner and size, px) as it stands on the ground (centre and size). */
export function boardRectToGround({ x, y, width, height }: BoardRect): GroundRect {
    return { ...boardToGround({ x: x + width / 2, y: y + height / 2 }), width: width * GROUND_PER_PX, depth: height * GROUND_PER_PX };
}

/** The stored top-left corner of an object of this pixel size whose centre stands at a ground point. */
export function groundCentreToBoard(centre: { x: number; z: number }, size: { width: number; height: number }): BoardPoint {
    const at = groundToBoard(centre);
    return { x: settle(at.x - size.width / 2), y: settle(at.y - size.height / 2) };
}

/** A ground length in board pixels (a resize). */
export function groundToBoardLength(length: number): number {
    return Math.round(length / GROUND_PER_PX);
}
