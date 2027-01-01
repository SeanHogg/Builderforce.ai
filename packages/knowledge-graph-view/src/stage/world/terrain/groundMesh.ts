/**
 * The island's ground as one mesh: rings of sea, sand and grass that follow the coast, each in its own colour, and the land inside
 * them. Two neighbours share their edge and never overlap, so nothing flickers and it is one draw. Design units. Pure.
 */

import { BufferAttribute, BufferGeometry, Color } from 'three';
import type { WorldTone } from '../../../scene/themeTokens';
import { coastRing } from './coastline';

/** From the open sea inwards: the distance from the shore where each colour starts. The last one fills the island. */
const BANDS: readonly { from: number; tone: WorldTone }[] = [
    { from: -Infinity, tone: 'seaDeep' },
    { from: -12, tone: 'sea' },
    { from: -7, tone: 'shallows' },
    { from: -0.5, tone: 'foam' },
    { from: 0, tone: 'sandWet' },
    { from: 0.7, tone: 'sand' },
    { from: 9, tone: 'meadow' },
];

/** Points along each ring. */
const SEGMENTS = 192;
/** The sea goes out to here, far behind the fog. */
const HORIZON = 420;

function horizon(): Float32Array {
    const ring = new Float32Array(SEGMENTS * 2);
    for (let i = 0; i < SEGMENTS; i += 1) {
        const angle = (i / SEGMENTS) * Math.PI * 2;
        ring[i * 2] = Math.cos(angle) * HORIZON;
        ring[i * 2 + 1] = Math.sin(angle) * HORIZON;
    }
    return ring;
}

const VERTICES = BANDS.length * SEGMENTS * 6;

/** The mesh with the colours of one theme. The caller disposes it. */
export function groundGeometry(tones: Readonly<Record<WorldTone, string>>): BufferGeometry {
    const position = new Float32Array(VERTICES * 3), colour = new Float32Array(VERTICES * 3), normal = new Float32Array(VERTICES * 3);
    const rings = BANDS.map(({ from }) => (Number.isFinite(from) ? coastRing(from, SEGMENTS) : horizon()));
    const middle = new Float32Array(SEGMENTS * 2);
    const paint = new Color();
    let vertex = 0;
    BANDS.forEach(({ tone }, band) => {
        const outer = rings[band]!, inner = rings[band + 1] ?? middle;
        paint.set(tones[tone]);
        for (let i = 0; i < SEGMENTS; i += 1) {
            const a = i * 2, b = ((i + 1) % SEGMENTS) * 2;
            // Wound so that both triangles face up.
            for (const [ring, at] of [[outer, a], [inner, a], [outer, b], [outer, b], [inner, a], [inner, b]] as const) {
                position[vertex * 3] = ring[at]!;
                position[vertex * 3 + 2] = ring[at + 1]!;
                normal[vertex * 3 + 1] = 1;
                paint.toArray(colour, vertex * 3);
                vertex += 1;
            }
        }
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('normal', new BufferAttribute(normal, 3));
    geometry.setAttribute('color', new BufferAttribute(colour, 3));
    return geometry;
}

/** The shore as line segments (x, y, z pairs), just inside the dry land. */
export function shorelineSegments(inland: number, y: number): number[] {
    const ring = coastRing(inland, SEGMENTS), points: number[] = [];
    for (let i = 0; i < ring.length; i += 2) {
        const next = (i + 2) % ring.length;
        points.push(ring[i]!, y, ring[i + 1]!, ring[next]!, y, ring[next + 1]!);
    }
    return points;
}
