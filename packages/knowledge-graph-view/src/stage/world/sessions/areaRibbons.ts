/**
 * How a session's area is painted on the ground (the design's `outline`): filled in the session's colour with round corners, its border
 * a glowing tube of that colour with a broken white line along it, and a light in each corner. The session the person is in is painted
 * stronger. Flat (`Ribbons`), so any number of sessions is one draw. Design units. Pure.
 */

import { sessionTone } from '../../../viewSpec/sessions/worldSessions';
import type { GroundRect } from '../../../viewSpec/worldEditing';
import { toneOf, type GroundPoint, type Ribbons } from '../field/ribbons';

/** Over the land, under what stands or is drawn on it. */
const AREA_Y = 0.02;
const LOOK = {
    entered: { fill: 0.2, tube: 0.12 },
    other: { fill: 0.09, tube: 0.079 },
} as const;
/** The glow on both sides of the border, and how faint it is. */
const GLOW = { half: 0.36, alpha: 0.22 } as const;
const LINE = { half: 0.03, alpha: 0.96, on: 0.47, off: 0.29 } as const;
/** However long the border is, its line has no more pieces than this: they grow longer. */
const MOST_PIECES = 400;
const LIGHT = { half: 0.17, glow: 0.42, glowAlpha: 0.35 } as const;
const CORNER = { most: 2, share: 0.42, steps: 6 } as const;

const cornerOf = ({ width, depth }: GroundRect): number => Math.min(CORNER.most, (width / 2) * CORNER.share, (depth / 2) * CORNER.share);

/** The border, once round from the middle of the south side and back to it. */
export function areaRing(rect: GroundRect): GroundPoint[] {
    const { x, z } = rect, a = rect.width / 2, b = rect.depth / 2, r = cornerOf(rect), points: GroundPoint[] = [{ x, z: z + b }];
    for (const [sx, sz, from] of [[1, 1, Math.PI / 2], [1, -1, 0], [-1, -1, -Math.PI / 2], [-1, 1, -Math.PI]] as const) {
        for (let i = 0; i <= CORNER.steps; i += 1) {
            const angle = from - (i / CORNER.steps) * (Math.PI / 2);
            points.push({ x: x + sx * (a - r) + Math.cos(angle) * r, z: z + sz * (b - r) + Math.sin(angle) * r });
        }
    }
    points.push({ x, z: z + b });
    return points;
}

/** The pieces of a broken line along these points, each `on` long with `off` between them: one walk from end to end. */
export function brokenLine(points: readonly GroundPoint[], on: number, off: number, most = MOST_PIECES): GroundPoint[][] {
    const lengths = points.map((p, i) => (i ? Math.hypot(p.x - points[i - 1]!.x, p.z - points[i - 1]!.z) : 0));
    const whole = lengths.reduce((sum, length) => sum + length, 0), count = Math.min(most, Math.max(1, Math.round(whole / (on + off))));
    const step = whole / count, drawn = step * (on / (on + off)), pieces: GroundPoint[][] = [];
    if (!whole) return pieces;
    let piece: GroundPoint[] = [points[0]!], gap = false, left = drawn;
    for (let i = 1; i < points.length; i += 1) {
        const a = points[i - 1]!, b = points[i]!, length = lengths[i]!;
        let at = 0;
        while (length - at > left) {
            at += left;
            const turn = { x: a.x + (b.x - a.x) * (at / length), z: a.z + (b.z - a.z) * (at / length) };
            if (gap) piece = [turn]; else { piece.push(turn); pieces.push(piece); }
            gap = !gap;
            left = gap ? step - drawn : drawn;
        }
        left -= length - at;
        if (!gap) piece.push(b);
    }
    // Rounding can leave the end of the last piece open.
    if (!gap && pieces.length < count) pieces.push(piece);
    return pieces;
}

/** `line`: the colour of the broken line; absent while the theme is not read yet, and then there is none. */
export function drawArea(ribbons: Ribbons, rect: GroundRect, hue: number, entered: boolean, line: string | undefined): void {
    const css = sessionTone(hue), { fill, tube } = LOOK[entered ? 'entered' : 'other'], ring = areaRing(rect), tone = toneOf(css);
    ribbons.fill(ring.slice(0, -1), AREA_Y, toneOf(css, fill));
    ribbons.strip(ring, GLOW.half, AREA_Y, toneOf(css, GLOW.alpha));
    ribbons.strip(ring, tube, AREA_Y, tone);
    const r = cornerOf(rect), inset = r * (1 - Math.SQRT1_2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x = rect.x + sx * (rect.width / 2 - inset), z = rect.z + sz * (rect.depth / 2 - inset);
        const spot = (half: number): GroundPoint[] => Array.from({ length: 8 }, (_, i) => ({ x: x + Math.cos(i * Math.PI / 4) * half, z: z + Math.sin(i * Math.PI / 4) * half }));
        ribbons.fill(spot(LIGHT.glow), AREA_Y, toneOf(css, LIGHT.glowAlpha));
        ribbons.fill(spot(LIGHT.half), AREA_Y, line ? toneOf(line) : tone);
    }
    if (line) for (const piece of brokenLine(ring, LINE.on, LINE.off)) ribbons.strip(piece, LINE.half, AREA_Y, toneOf(line, LINE.alpha));
}
