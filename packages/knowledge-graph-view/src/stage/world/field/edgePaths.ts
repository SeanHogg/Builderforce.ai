/**
 * How a connection runs over the ground: from the border of one object to the border of the other, bowed a little to its right so
 * A → B and B → A are two paths, with an arrow's head at the far end. Pure.
 */

import type { GroundRect, WorldObjectEdge } from '../../../viewSpec/worldEditing';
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
export function edgeCurve(from: GroundRect, to: GroundRect, straight = false): EdgeCurve | null {
    const dx = to.x - from.x, dz = to.z - from.z, length = Math.hypot(dx, dz), bow = straight ? 0 : BOW;
    if (length < 1e-6) return null;
    const c = { x: (from.x + to.x) / 2 - dz * bow, z: (from.z + to.z) / 2 + dx * bow };
    const a = borderTowards(from, c), b = borderTowards(to, c);
    // Overlapping objects: the far border lies behind the near one.
    return (b.x - a.x) * dx + (b.z - a.z) * dz > 0 ? { a, c, b } : null;
}

export function pointOn({ a, c, b }: EdgeCurve, t: number): GroundPoint {
    const s = 1 - t;
    return { x: s * s * a.x + 2 * s * t * c.x + t * t * b.x, z: s * s * a.z + 2 * s * t * c.z + t * t * b.z };
}

/** An arrow's head whose point is `tip`, coming from `from`: where its line begins, and its two back corners. */
function headAt(tip: GroundPoint, from: GroundPoint, half: number): { neck: GroundPoint; corners: [GroundPoint, GroundPoint] } {
    const dx = tip.x - from.x, dz = tip.z - from.z, length = Math.hypot(dx, dz) || 1, ux = dx / length, uz = dz / length;
    const neck = { x: tip.x - ux * HEAD_LENGTH, z: tip.z - uz * HEAD_LENGTH }, wide = Math.max(HEAD_HALF, half * 2.5);
    return { neck, corners: [{ x: neck.x - uz * wide, z: neck.z + ux * wide }, { x: neck.x + uz * wide, z: neck.z - ux * wide }] };
}

/** A broken line: a piece and the gap after it, of these lengths; no more pieces than this, however long the path. */
const DASHES = { dashed: [0.32, 0.2], dotted: [0.08, 0.16] } as const, MAX_PIECES = 80;

/** A path's line, whole or broken. */
export function drawShaft(ribbons: Ribbons, shaft: EdgeCurve, half: number, y: number, tone: Tone, dash: WorldObjectEdge['dash']): void {
    if (!dash) return ribbons.strip(Array.from({ length: STEPS + 1 }, (_, i) => pointOn(shaft, i / STEPS)), half, y, tone);
    const [on, off] = DASHES[dash], length = Math.hypot(shaft.b.x - shaft.a.x, shaft.b.z - shaft.a.z);
    const pieces = Math.min(MAX_PIECES, Math.max(1, Math.round(length / (on + off)))), share = on / (on + off);
    for (let i = 0; i < pieces; i += 1) ribbons.strip([pointOn(shaft, i / pieces), pointOn(shaft, (i + share) / pieces)], half, y, tone);
}

/** Draws a path and what sits on its ends, the ends in a tone of their own (`head`) where they have one. */
export function drawEdge(ribbons: Ribbons, curve: EdgeCurve, half: number, y: number, tone: Tone, { dash, ends }: Pick<WorldObjectEdge, 'dash' | 'ends'> = {}, head = tone): void {
    const far = headAt(curve.b, curve.c, half), near = headAt(curve.a, curve.c, half);
    const filled = ends !== 'open' && ends !== 'none';
    drawShaft(ribbons, { ...curve, a: ends === 'both' ? near.neck : curve.a, b: filled ? far.neck : curve.b }, half, y, tone, dash);
    if (filled) ribbons.triangle([curve.b, ...far.corners], y, head);
    if (ends === 'both') ribbons.triangle([curve.a, ...near.corners], y, head);
    if (ends === 'open') for (const corner of far.corners) ribbons.strip([corner, curve.b], half, y, head);
}
