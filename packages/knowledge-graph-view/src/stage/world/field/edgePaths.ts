/**
 * How a connection runs over the ground: from the border of one object to the border of the other, bowed a little to its right so
 * A → B and B → A are two paths, with a chevron near the far end. Pure.
 */

import type { GroundRect, WorldObjectEdge } from '../../../viewSpec/worldEditing';
import type { GroundPoint, Ribbons, Tone } from './ribbons';

/** A quadratic curve: start, control point, end. */
export interface EdgeCurve { a: GroundPoint; c: GroundPoint; b: GroundPoint }

const STEPS = 12;
/** The bow's height as a share of the path's length. */
const BOW = 0.12;
/** A path ends this far outside the object it points at. */
const GAP = 0.08;

/** Where the line from a rectangle's centre towards `to` (another point than that centre) is `gap` outside the rectangle. */
export function borderTowards(rect: GroundRect, to: GroundPoint, gap = GAP): GroundPoint {
    const dx = to.x - rect.x, dz = to.z - rect.z;
    const reach = Math.min(dx ? (rect.width / 2 + gap) / Math.abs(dx) : Infinity, dz ? (rect.depth / 2 + gap) / Math.abs(dz) : Infinity);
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

/** What is painted at an end: two arms that meet in a point, which lies `back` before the path's end. `long` and `wide` are each arm's reach. */
interface Head { readonly back: number; readonly long: number; readonly wide: number }
/** The design's chevron, painted on the road; an open arrow is larger, with its point at the object itself. */
const CHEVRON: Head = { back: 0.95, long: 0.253, wide: 0.21 }, OPEN: Head = { back: 0, long: 0.5, wide: 0.34 };
const ARM_HALF = 0.034;
/** A head lies no further back than this share of a short path. */
const MOST_BACK = 1 / 3;

/** Paints a head at the far end of the path, pointing along it. */
function drawHead(ribbons: Ribbons, curve: EdgeCurve, { back, long, wide }: Head, y: number, { tone, scale }: HeadLook): void {
    const length = Math.hypot(curve.b.x - curve.a.x, curve.b.z - curve.a.z), size = Math.min(scale, length);
    const t = 1 - Math.min((back * scale) / length, MOST_BACK), tip = pointOn(curve, t), before = pointOn(curve, t - 0.05);
    const dx = tip.x - before.x, dz = tip.z - before.z, step = Math.hypot(dx, dz) || 1, ux = dx / step, uz = dz / step;
    for (const side of [-wide, wide]) {
        ribbons.strip([{ x: tip.x - (ux * long + uz * side) * size, z: tip.z - (uz * long - ux * side) * size }, tip], ARM_HALF * size, y, tone);
    }
}

/** The colour of a path's ends, and how large they are; 1 is the design's. */
export interface HeadLook { tone: Tone; scale: number }

/** A broken line: a piece and the gap after it, of these lengths; no more pieces than this, however long the path. */
const DASHES = { dashed: [0.32, 0.2], dotted: [0.08, 0.16] } as const, MAX_PIECES = 80;

/** A path's line, whole or broken. */
export function drawShaft(ribbons: Ribbons, shaft: EdgeCurve, half: number, y: number, tone: Tone, dash: WorldObjectEdge['dash']): void {
    if (!dash) return ribbons.strip(Array.from({ length: STEPS + 1 }, (_, i) => pointOn(shaft, i / STEPS)), half, y, tone);
    const [on, off] = DASHES[dash], length = Math.hypot(shaft.b.x - shaft.a.x, shaft.b.z - shaft.a.z);
    const pieces = Math.min(MAX_PIECES, Math.max(1, Math.round(length / (on + off)))), share = on / (on + off);
    for (let i = 0; i < pieces; i += 1) ribbons.strip([pointOn(shaft, i / pieces), pointOn(shaft, (i + share) / pieces)], half, y, tone);
}

/** Draws a path and what its person put on its ends: a chevron at the far one unless they chose otherwise. */
export function drawEdge(ribbons: Ribbons, curve: EdgeCurve, half: number, y: number, tone: Tone, { dash, ends }: Pick<WorldObjectEdge, 'dash' | 'ends'> = {}, head: HeadLook = { tone, scale: 1 }): void {
    drawShaft(ribbons, curve, half, y, tone, dash);
    if (ends !== 'none') drawHead(ribbons, curve, ends === 'open' ? OPEN : CHEVRON, y, head);
    if (ends === 'both') drawHead(ribbons, { a: curve.b, c: curve.c, b: curve.a }, CHEVRON, y, head);
}
