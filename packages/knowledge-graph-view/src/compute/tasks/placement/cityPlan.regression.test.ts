/** regression: a code city of any size keeps to its own quarters, on dry land. */
import { describe, expect, it } from 'vitest';
import { WORLD_GEOMETRY } from '@builderforce/agent-world/placement';
import { fixedSites, isDryLand } from '../../../stage/world/terrain/worldTerrain';
import { CITY_QUARTERS, DISTRICT_GRID, planCity } from './cityPlan';

const { buildingPitch, districtPadding } = WORLD_GEOMETRY;
const EDGE = 1e-3;

function districts(counts: readonly number[]) {
    const { scale, lots } = planCity(counts);
    return lots.map(({ x, z, columns }, i) => {
        const w = (columns * buildingPitch + districtPadding) * scale;
        const h = (Math.ceil(counts[i]! / columns) * buildingPitch + districtPadding) * scale;
        return { x: x - w / 2, y: z - h / 2, w, h };
    });
}

describe('where the code city stands', () => {
    it('a usual city is the mockup\'s: districts in pairs beside the HQ, full size', () => {
        const { scale, lots } = planCity([2, 2, 2, 2]);
        expect(scale).toBe(1);
        expect(lots.map(({ x }) => Math.abs(x))).toEqual(Array(4).fill(DISTRICT_GRID.side));
        expect([lots[0]!.z, lots[2]!.z]).toEqual([DISTRICT_GRID.firstZ, DISTRICT_GRID.firstZ + DISTRICT_GRID.pitch]);
    });

    it('regression: a city a little too deep for its two quarters stands smaller beside the HQ, not behind it', () => {
        const counts = [6, 6, 6, 6], { scale, lots } = planCity(counts);
        expect(scale).toBeLessThan(1);
        expect(scale).toBeGreaterThanOrEqual(0.6);
        const { west, east } = CITY_QUARTERS;
        for (const { z } of lots) expect(z).toBeGreaterThan(west.y);
        expect(lots.filter(({ x }) => x < 0)).toHaveLength(2);
        expect(lots.filter(({ x }) => x > east.x)).toHaveLength(2);
    });

    it.each([7, 12, 30, 80])('regression: with %i districts nothing leaves the quarters, and no two share ground', (many) => {
        const counts = Array.from({ length: many }, (_, i) => 3 + ((i * 7) % 20)), rects = districts(counts);
        expect(rects).toHaveLength(many);
        for (const { x, y, w, h } of rects) {
            expect(Object.values(CITY_QUARTERS).some((quarter) => x >= quarter.x - EDGE && x + w <= quarter.x + quarter.w + EDGE
                && y >= quarter.y - EDGE && y + h <= quarter.y + quarter.h + EDGE)).toBe(true);
        }
        const shared = rects.flatMap((a, i) => rects.slice(i + 1).filter((b) => a.x < b.x + b.w - EDGE && b.x < a.x + a.w - EDGE && a.y < b.y + b.h - EDGE && b.y < a.y + a.h - EDGE));
        expect(shared).toEqual([]);
    });

    it('regression: every quarter is dry and is fixed ground, so no session is laid on it', () => {
        const fixed = fixedSites().map(({ rect }) => rect);
        for (const { x, y, w, h } of Object.values(CITY_QUARTERS)) {
            for (const [cx, cz] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h], [x + w / 2, y + h / 2]] as const) {
                expect(isDryLand(cx, cz)).toBe(true);
                expect(fixed.some((rect) => cx >= rect.x - EDGE && cx <= rect.x + rect.w + EDGE && cz >= rect.y - EDGE && cz <= rect.y + rect.h + EDGE)).toBe(true);
            }
        }
    });
});
