/**
 * How a connection runs over the ground: from the border of one object to the border of the other, bowed a little to its right so
 * A → B and B → A are two paths, with an arrow's head at the far end. Pure.
 */

import type { GroundRect } from '../../../viewSpec/worldEditing';
import type { GroundPoint, Ribbons, Tone } from './ribbons';

/** A quadratic curve: start, control point, end. */
export interface EdgeCurve { a: GroundPoint; c: GroundPoint; b: GroundPoint }

const STEPS = 12;
/** The bow's height as a share of the path's length. */
const BOW = 0.12;
const HEAD_LENGTH = 0.42, HEAD_HALF = 0.2;
/** A path ends this far outside the object it points at. */
const GAP = 0.08;

/** Where the line from a rectangle's centre towards `to` leaves the rectangle. */
function borderTowards(rect: GroundRect, to: GroundPoint): GroundPoint {
    const dx = to.x - rect.x, dz = to.z - rect.z;
    const reach = Math.min(dx ? (rect.width / 2 + GAP) / Math.abs(dx) : Infinity, dz ? (rect.depth / 2 + GAP) / Math.abs(dz) : Infinity);
    return { x: rect.x + dx * reach, z: rect.z + dz * reach };
}

/** The path between two objects; null when they overlap so far that there is no ground between them. */
export function edgeCurve(from: GroundRect, to: GroundRect): EdgeCurve | null {
    const dx = to.x - from.x, dz = to.z - from.z, length = Math.hypot(dx, dz);
    if (length < 1e-6) return null;
    const c = { x: (from.x + to.x) / 2 - dz * BOW, z: (from.z + to.z) / 2 + dx * BOW };
    const a = borderTowards(from, c), b = borderTowards(to, c);
    // Overlapping objects: the far border lies behind the near one.
    return (b.x - a.x) * dx + (b.z - a.z) * dz > 0 ? { a, c, b } : null;
}

export function pointOn({ a, c, b }: EdgeCurve, t: number): GroundPoint {
    const s = 1 - t;
    return { x: s * s * a.x + 2 * s * t * c.x + t * t * b.x, z: s * s * a.z + 2 * s * t * c.z + t * t * b.z };
}

/** Draws a path and its head. */
export function drawEdge(ribbons: Ribbons, curve: EdgeCurve, half: number, y: number, tone: Tone): void {
    const { c, b } = curve;
    const dx = b.x - c.x, dz = b.z - c.z, length = Math.hypot(dx, dz) || 1, ux = dx / length, uz = dz / length;
    const neck = { x: b.x - ux * HEAD_LENGTH, z: b.z - uz * HEAD_LENGTH };
    const shaft = { ...curve, b: neck };
    ribbons.strip(Array.from({ length: STEPS + 1 }, (_, i) => pointOn(shaft, i / STEPS)), half, y, tone);
    const wide = Math.max(HEAD_HALF, half * 2.5);
    ribbons.triangle(b, { x: neck.x - uz * wide, z: neck.z + ux * wide }, { x: neck.x + uz * wide, z: neck.z - ux * wide }, y, tone);
}
