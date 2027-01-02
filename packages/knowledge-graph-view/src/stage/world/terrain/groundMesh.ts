/**
 * The island's ground as one mesh: the bands of sea, sand and meadow round the land (`shoreBands.ts`), each in its own colour, and the
 * woodland inside them. Two neighbours share their edge and never overlap, so nothing flickers and it is one draw. Design units. Pure.
 */

import { BufferAttribute, BufferGeometry, Color } from 'three';
import type { WorldTone } from '../../../scene/themeTokens';
import { bandLines, GROUND_MIDDLE, GROUND_TONES, RAY_COUNT, shoreLine } from './shoreBands';

/** Every band has both its lines for itself, so that its colour ends sharply. The last corner is the island's middle. */
const CORNERS = GROUND_TONES.length * RAY_COUNT * 2 + 1;

interface GroundShape { readonly position: Float32Array; readonly index: Uint32Array }

function groundShape(): GroundShape {
    const lines = bandLines(), position = new Float32Array(CORNERS * 3), index: number[] = [];
    const put = (corner: number, x: number, z: number) => { position[corner * 3] = x; position[corner * 3 + 2] = z; };
    GROUND_TONES.forEach((_, band) => {
        const outer = band * RAY_COUNT * 2, inner = outer + RAY_COUNT;
        for (let a = 0; a < RAY_COUNT; a += 1) {
            const b = (a + 1) % RAY_COUNT;
            put(outer + a, lines[band]![a * 2]!, lines[band]![a * 2 + 1]!);
            put(inner + a, lines[band + 1]![a * 2]!, lines[band + 1]![a * 2 + 1]!);
            // Wound so that both triangles face up.
            index.push(outer + a, inner + a, outer + b, outer + b, inner + a, inner + b);
        }
    });
    const middle = CORNERS - 1, last = middle - RAY_COUNT;
    put(middle, ...GROUND_MIDDLE);
    for (let a = 0; a < RAY_COUNT; a += 1) index.push(last + a, middle, last + ((a + 1) % RAY_COUNT));
    return { position, index: Uint32Array.from(index) };
}

/** The coast never moves, so its bands are laid out once, when they are first drawn. */
let shape: GroundShape | null = null;

/** The mesh with the colours of one theme. The caller disposes it. */
export function groundGeometry(tones: Readonly<Record<WorldTone, string>>): BufferGeometry {
    const { position, index } = (shape ??= groundShape()), colour = new Float32Array(CORNERS * 3), paint = new Color();
    GROUND_TONES.forEach((tone, band) => {
        paint.set(tones[tone]);
        const from = band * RAY_COUNT * 2, end = band === GROUND_TONES.length - 1 ? CORNERS : from + RAY_COUNT * 2;
        for (let corner = from; corner < end; corner += 1) paint.toArray(colour, corner * 3);
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('color', new BufferAttribute(colour, 3));
    geometry.setIndex(new BufferAttribute(index, 1));
    return geometry;
}

/** The shore as line segments (x, y, z pairs), just inside the dry land. */
export function shorelineSegments(inland: number, y: number): number[] {
    const ring = shoreLine(inland), points: number[] = [];
    for (let i = 0; i < ring.length; i += 2) {
        const next = (i + 2) % ring.length;
        points.push(ring[i]!, y, ring[i + 1]!, ring[next]!, y, ring[next + 1]!);
    }
    return points;
}
