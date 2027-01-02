import { describe, expect, it } from 'vitest';
import { Ribbons, type Tone } from '../field/ribbons';
import { isDryLand } from '../terrain/worldTerrain';
import { drawLitGround, dryRows, hatchOf, openRows, without } from './litGround';
import { groundRefusal, sessionObstacles } from './sessionGround';

const tone = (n: number): Tone => [n, 0, 0, 1];

describe('the lit ground', () => {
    it('cuts stretches out of a stretch', () => {
        expect(without([[0, 10]], [[3, 5]])).toEqual([[0, 3], [5, 10]]);
        expect(without([[0, 10]], [[-2, 4], [8, 12]])).toEqual([[4, 8]]);
        expect(without([[0, 10]], [[10, 12], [-3, 0]])).toEqual([[0, 10]]);
        expect(without([[0, 10]], [[0, 10]])).toEqual([]);
    });

    it('regression: only dry land is lit, and none of it that is taken', () => {
        const taken = { x: 60, y: 0, w: 14, h: 10 };
        const before = dryRows().find(({ z }) => z === 4.5)!, after = openRows([taken]).find(({ z }) => z === 4.5)!;
        expect(before.runs.some(([a, b]) => a <= 60 && b >= 74)).toBe(true);
        expect(after.runs.some(([a, b]) => a < 74 && b > 60)).toBe(false);
        for (const { z, runs } of openRows([taken])) for (const [a, b] of runs) {
            expect(isDryLand(Math.ceil(a) + 0.5, z)).toBe(true);
            expect(isDryLand(Math.floor(b) - 0.5, z)).toBe(true);
        }
    });

    it('regression: what stands on lit ground is allowed by the placement rule', () => {
        const obstacles = sessionObstacles([{ id: 'a', title: 'A', area: { x: 70, y: 0, w: 14, h: 10 } }]);
        const rows = openRows(obstacles.map(({ rect }) => rect)), lit = (x: number, z: number) => rows.find((row) => Math.abs(row.z - z) <= 0.5)?.runs.some(([a, b]) => x > a && x < b) ?? false;
        for (let x = -60; x <= 90; x += 10) for (let z = -60; z <= 30; z += 10) {
            const spot = { x: x - 0.4, y: z + 0.1, w: 0.8, h: 0.8 };
            if (groundRefusal(spot, obstacles) === null) expect(lit(x, z + 0.5)).toBe(true);
        }
    });

    it('hatches a rectangle with lines that stay inside it', () => {
        const rect = { x: 2, y: 3, w: 6, h: 4 }, lines = hatchOf(rect);
        expect(lines.length).toBeGreaterThan(4);
        for (const { x, z } of lines.flat()) {
            expect(x).toBeGreaterThanOrEqual(2 - 1e-9); expect(x).toBeLessThanOrEqual(8 + 1e-9);
            expect(z).toBeGreaterThanOrEqual(3 - 1e-9); expect(z).toBeLessThanOrEqual(7 + 1e-9);
        }
    });

    it('regression: open land, the taken rectangle and the shore each have their own colour', () => {
        const ribbons = new Ribbons();
        drawLitGround(ribbons, sessionObstacles([{ id: 'a', title: 'A', area: { x: 70, y: 0, w: 14, h: 10 } }]),
            { open: tone(0.1), grid: tone(0.2), shore: tone(0.3), taken: tone(0.4), hatch: tone(0.5), edge: tone(0.6) }, 0.03);
        expect(new Set(ribbons.tones.filter((_, i) => i % 4 === 0))).toEqual(new Set([0.1, 0.2, 0.3, 0.4, 0.5, 0.6]));
    });
});
