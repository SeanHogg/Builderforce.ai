import { describe, expect, it } from 'vitest';
import * as billboard from './Billboard';
import {
    BAND, CATWALK, FACE, FOOTINGS, FRAME, LAMP_ARMS, LAMP_GLOW, LAMPS, LOGO, POSTS, TEXT_LINES,
    type BillboardPart, type BillboardRepeat,
} from './Billboard';
import type { Shape } from '../worldShapes';
import type { Triple } from './landmarkSites';

/** Half the shape's size on each axis; the logo disc is a cylinder turned a quarter about x, so its height lies along z. */
function halfExtent(shape: Shape): Triple {
    if (shape[0] === 'box') return [shape[1] / 2, shape[2] / 2, shape[3] / 2];
    if (shape[0] === 'cyl') {
        const r = Math.max(shape[1], shape[2]);
        return shape === LOGO.shape ? [r, r, shape[3] / 2] : [r, shape[3] / 2, r];
    }
    throw new Error(`unexpected shape ${shape[0]}`);
}

const SINGLES: readonly BillboardPart[] = [FRAME, FACE, BAND, LOGO, CATWALK];
const REPEATS: readonly BillboardRepeat[] = [POSTS, FOOTINGS, TEXT_LINES, LAMP_ARMS, LAMPS];
const PLACED: readonly { shape: Shape; at: Triple }[] = [
    ...SINGLES,
    ...REPEATS.flatMap((r) => r.at.map((at) => ({ shape: r.shape, at }))),
];

describe('the billboard layout', () => {
    it('stays inside the 6 x 6 footprint, on the ground and at most 5 high', () => {
        for (const { shape, at } of PLACED) {
            const [hx, hy, hz] = halfExtent(shape);
            expect(Math.abs(at[0]) + hx).toBeLessThanOrEqual(3);
            expect(Math.abs(at[2]) + hz).toBeLessThanOrEqual(3);
            expect(at[1] - hy).toBeGreaterThanOrEqual(0);
            expect(at[1] + hy).toBeLessThanOrEqual(5);
        }
    });

    it('stands on the ground: the footings touch y = 0', () => {
        const lowest = Math.min(...PLACED.map(({ shape, at }) => at[1] - halfExtent(shape)[1]));
        expect(lowest).toBeCloseTo(0);
    });

    it('puts the ad on the face and the lamps in front of it', () => {
        const faceFront = FACE.at[2] + halfExtent(FACE.shape)[2];
        for (const part of [BAND, LOGO]) expect(part.at[2]).toBeGreaterThan(FACE.at[2]);
        for (const at of TEXT_LINES.at) expect(at[2]).toBeGreaterThan(FACE.at[2]);
        for (const at of LAMPS.at) expect(at[2]).toBeGreaterThan(faceFront);
    });

    it('lights the lamps brighter while an agent is here', () => {
        expect(LAMP_GLOW.busy).toBeGreaterThan(LAMP_GLOW.idle);
    });

    it('regression: the component is a function export named Billboard', () => {
        expect(typeof billboard.Billboard).toBe('function');
        expect(billboard.Billboard.name).toBe('Billboard');
    });
});
