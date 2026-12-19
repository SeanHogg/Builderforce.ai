import { describe, expect, it } from 'vitest';
import * as outline from './OutlineMap';
import {
    OUTLINE_BOARD, OUTLINE_DISC, OUTLINE_FACE, OUTLINE_I_DOT, OUTLINE_I_STEM, OUTLINE_LINE_DEPTH, OUTLINE_LINE_HEIGHT,
    OUTLINE_LINE_WIDTH, OUTLINE_LINES, OUTLINE_POST, OUTLINE_ROW_DEPTHS, OUTLINE_SLAB,
} from './OutlineMap';
import type { Triple } from './landmarkSites';

/** The envelope every landmark draws in: a 6×6 footprint round the origin, ground at y = 0, at most 5 tall. */
const HALF = 3;
const TOP = 5;

function expectInside(name: string, [x, y, z]: Triple, [w, h, d]: Triple) {
    expect(Math.abs(x) + w / 2, `${name} x`).toBeLessThanOrEqual(HALF);
    expect(Math.abs(z) + d / 2, `${name} z`).toBeLessThanOrEqual(HALF);
    expect(y - h / 2, `${name} bottom`).toBeGreaterThanOrEqual(0);
    expect(y + h / 2, `${name} top`).toBeLessThanOrEqual(TOP);
}

describe('the outline signpost', () => {
    it('keeps every part inside the 6×6×5 envelope', () => {
        expectInside('slab', OUTLINE_SLAB.at, OUTLINE_SLAB.size);
        expectInside('board', OUTLINE_BOARD.at, OUTLINE_BOARD.size);
        expectInside('face', OUTLINE_FACE.at, OUTLINE_FACE.size);
        OUTLINE_POST.at.forEach((at, i) => expectInside(`post ${i}`, at, OUTLINE_POST.size));
        // The disc is turned to face forward: its radius spans x and y, its depth z.
        const r = OUTLINE_DISC.radius;
        expectInside('disc', OUTLINE_DISC.at, [2 * r, 2 * r, OUTLINE_DISC.depth]);
        expectInside('i stem', OUTLINE_I_STEM.at, OUTLINE_I_STEM.size);
        const dot = 2 * OUTLINE_I_DOT.radius;
        expectInside('i dot', OUTLINE_I_DOT.at, [dot, dot, dot]);
        OUTLINE_LINES.forEach((row, depth) => row.forEach((at) =>
            expectInside(`line ${depth}`, at, [OUTLINE_LINE_WIDTH[depth], OUTLINE_LINE_HEIGHT, OUTLINE_LINE_DEPTH])));
    });

    it('places one bar per row, on the board face, indented and shorter by depth', () => {
        expect(OUTLINE_LINES.flat()).toHaveLength(OUTLINE_ROW_DEPTHS.length);
        const faceHalfW = OUTLINE_FACE.size[0] / 2;
        const lefts = OUTLINE_LINES.map((row, depth) => row[0][0] - OUTLINE_LINE_WIDTH[depth] / 2);
        for (let depth = 1; depth < OUTLINE_LINE_WIDTH.length; depth++) {
            expect(OUTLINE_LINE_WIDTH[depth]).toBeLessThan(OUTLINE_LINE_WIDTH[depth - 1]);
            expect(lefts[depth]).toBeGreaterThan(lefts[depth - 1]);
        }
        OUTLINE_LINES.forEach((row, depth) => row.forEach(([x, y]) => {
            expect(Math.abs(x) + OUTLINE_LINE_WIDTH[depth] / 2).toBeLessThanOrEqual(faceHalfW);
            expect(Math.abs(y - OUTLINE_FACE.at[1])).toBeLessThanOrEqual(OUTLINE_FACE.size[1] / 2);
        }));
    });

    it('regression: the outline landmark is a function component exported as OutlineMap', () => {
        expect(typeof outline.OutlineMap).toBe('function');
        expect(outline.OutlineMap.name).toBe('OutlineMap');
    });
});
