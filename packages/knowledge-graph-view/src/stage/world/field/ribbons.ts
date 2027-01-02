/**
 * Flat ribbons on the ground (an edge, an outline, an ink mark): a line of ground points turned into one strip of triangles of a
 * given width, collected with its colour so many marks are ONE geometry and one draw. Pure, except for the last function, which
 * hands the arrays to a three.js geometry.
 */

import { BufferGeometry, Color, Float32BufferAttribute, SRGBColorSpace } from 'three';

export interface GroundPoint { x: number; z: number }
/** Red, green, blue and alpha, 0..1. */
export type Tone = readonly [number, number, number, number];

const scratch = new Color(), rgb = { r: 0, g: 0, b: 0 };

/** A resolved CSS colour as a vertex tone: the sRGB numbers, unconverted, as the stage's own overlays are painted. */
export function toneOf(css: string, alpha = 1): Tone {
    scratch.setStyle(css).getRGB(rgb, SRGBColorSpace);
    return [rgb.r, rgb.g, rgb.b, alpha];
}

export class Ribbons {
    readonly positions: number[] = [];
    readonly tones: number[] = [];
    readonly index: number[] = [];

    /** A line `2 × half` wide through these points, at height `y`. Fewer than two distinct points draw nothing. */
    strip(points: readonly GroundPoint[], half: number, y: number, tone: Tone): void {
        const line = points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1]!.x, p.z - points[i - 1]!.z) > 1e-6);
        if (line.length < 2) return;
        const first = this.positions.length / 3;
        line.forEach((p, i) => {
            const before = line[Math.max(0, i - 1)]!, after = line[Math.min(line.length - 1, i + 1)]!;
            const dx = after.x - before.x, dz = after.z - before.z, length = Math.hypot(dx, dz) || 1;
            const nx = (-dz / length) * half, nz = (dx / length) * half;
            this.positions.push(p.x + nx, y, p.z + nz, p.x - nx, y, p.z - nz);
            this.tones.push(...tone, ...tone);
            if (i > 0) { const at = first + i * 2; this.index.push(at - 2, at - 1, at, at - 1, at + 1, at); }
        });
    }

    /** A filled triangle (an arrow's head). */
    triangle([a, b, c]: readonly [GroundPoint, GroundPoint, GroundPoint], y: number, tone: Tone): void {
        const first = this.positions.length / 3;
        this.positions.push(a.x, y, a.z, b.x, y, b.z, c.x, y, c.z);
        this.tones.push(...tone, ...tone, ...tone);
        this.index.push(first, first + 1, first + 2);
    }

    /** The ground inside these corners, given in turn round a shape without a dent. */
    fill(corners: readonly GroundPoint[], y: number, tone: Tone): void {
        const first = this.positions.length / 3;
        corners.forEach(({ x, z }, i) => {
            this.positions.push(x, y, z);
            this.tones.push(...tone);
            if (i > 1) this.index.push(first, first + i - 1, first + i);
        });
    }

    /** The outline of a rectangle: four strips whose ends cover the corners. */
    outline(rect: { x: number; z: number; width: number; depth: number }, half: number, y: number, tone: Tone): void {
        const west = rect.x - rect.width / 2, east = rect.x + rect.width / 2, north = rect.z - rect.depth / 2, south = rect.z + rect.depth / 2;
        this.strip([{ x: west - half, z: north }, { x: east + half, z: north }], half, y, tone);
        this.strip([{ x: west - half, z: south }, { x: east + half, z: south }], half, y, tone);
        this.strip([{ x: west, z: north }, { x: west, z: south }], half, y, tone);
        this.strip([{ x: east, z: north }, { x: east, z: south }], half, y, tone);
    }
}

/** Puts the collected ribbons in a geometry (replacing what it drew). */
export function layRibbons(ribbons: Ribbons, geometry: BufferGeometry): void {
    geometry.setAttribute('position', new Float32BufferAttribute(ribbons.positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(ribbons.tones, 4));
    geometry.setIndex(ribbons.index);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
}
