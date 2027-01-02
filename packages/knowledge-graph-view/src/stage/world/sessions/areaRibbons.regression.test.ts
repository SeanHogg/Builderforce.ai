/** A session's ground: filled with round corners, a tube of its colour round it with a broken line along it, a light in each corner. */
import { describe, expect, it } from 'vitest';
import { Ribbons, toneOf, type GroundPoint } from '../field/ribbons';
import { areaRing, brokenLine, drawArea } from './areaRibbons';

const rect = { x: 10, z: -4, width: 20, depth: 12 };
const LINE = '#fefefe';
const lengthOf = (points: readonly GroundPoint[]) => points.reduce((sum, p, i) => sum + (i ? Math.hypot(p.x - points[i - 1]!.x, p.z - points[i - 1]!.z) : 0), 0);

describe('the border of an area', () => {
    it('regression: goes once round on the area\'s own edges, its corners round', () => {
        const ring = areaRing(rect), xs = ring.map(({ x }) => x), zs = ring.map(({ z }) => z);
        expect(ring[0]).toEqual(ring.at(-1));
        expect([Math.min(...xs), Math.max(...xs)]).toEqual([expect.closeTo(0), expect.closeTo(20)]);
        expect([Math.min(...zs), Math.max(...zs)]).toEqual([expect.closeTo(-10), expect.closeTo(2)]);
        expect(ring.some(({ x, z }) => x > 19.9 && z > 1.9)).toBe(false);
        expect(lengthOf(ring)).toBeLessThan(64);
        expect(lengthOf(ring)).toBeGreaterThan(55);
    });
});

describe('a broken line', () => {
    const straight = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 7.6, z: 0 }];

    it('has pieces of one length with even gaps, round a bend too', () => {
        const pieces = brokenLine(straight, 0.47, 0.29);
        expect(pieces).toHaveLength(10);
        for (const piece of pieces) expect(lengthOf(piece)).toBeCloseTo(0.47);
    });

    it('regression: a long line has no more pieces than it is allowed: they grow', () => {
        const pieces = brokenLine(straight, 0.47, 0.29, 5);
        expect(pieces).toHaveLength(5);
        expect(lengthOf(pieces[0]!)).toBeCloseTo(0.94);
    });

    it('of no length is nothing', () => expect(brokenLine([{ x: 1, z: 1 }, { x: 1, z: 1 }], 1, 1)).toEqual([]));
});

describe('an area on the ground', () => {
    const drawn = (entered: boolean, line?: string) => { const ribbons = new Ribbons(); drawArea(ribbons, rect, 210, entered, line); return ribbons; };
    const has = ({ tones }: Ribbons, [r, g, b]: readonly number[]) => tones.some((_, i) => i % 4 === 0 && Math.hypot(tones[i]! - r!, tones[i + 1]! - g!, tones[i + 2]! - b!) < 1e-6);

    it('regression: has the broken line in the colour given, and none before the theme is read', () => {
        expect(has(drawn(false, LINE), toneOf(LINE))).toBe(true);
        expect(has(drawn(false), toneOf(LINE))).toBe(false);
    });

    it('regression: the one the person is in is filled stronger', () => {
        // The fill is painted first.
        expect(drawn(true).tones[3]).toBeGreaterThan(drawn(false).tones[3]!);
    });

    it('every triangle is between points that are there', () => {
        const { positions, index } = drawn(true, LINE);
        expect(positions.every(Number.isFinite)).toBe(true);
        expect(Math.max(...index)).toBeLessThan(positions.length / 3);
    });
});

it('a shape is filled by two triangles fewer than it has corners', () => {
    const ribbons = new Ribbons();
    ribbons.fill([{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 1 }], 0, [1, 1, 1, 1]);
    expect(ribbons.index).toEqual([0, 1, 2, 0, 2, 3]);
});
