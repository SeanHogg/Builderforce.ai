/** The empty lots the missing fundamentals stand on ("What am I missing?", mockup `GHOSTS`). */
import { describe, expect, it } from 'vitest';
import { capabilityLots, LOT_HEIGHT } from './capabilityLots';
import { GHOST_DASH, writeGhostEdges } from './Ghosts';

const building = (x: number, z: number, foot = 2) => ({ slot: 0, key: 'st:a', x, z, top: 1, foot, files: 1, district: -1 });

describe('capabilityLots', () => {
    it('stands none when nothing is missing', () => {
        expect(capabilityLots({ buildings: [building(0, 0)] }, [])).toEqual([]);
    });

    it('lays a row along the city\'s front edge, clear of every building, one lot per fundamental in order', () => {
        const city = [building(0, 0), building(6, 4, 4)];
        const lots = capabilityLots({ buildings: city }, [{ id: 'health' }, { id: 'backup' }]);
        expect(lots.map((l) => l.id)).toEqual(['health', 'backup']);
        // As wide as the city's widest building, and never wider than the row is kept for.
        expect(lots.every((l) => l.top === LOT_HEIGHT && l.foot === 3.6 && l.key === `ghost:${l.id}`)).toBe(true);
        // The middle of the row in front of the city's quarters.
        for (const l of lots) expect(l.z).toBeCloseTo(26.8);
        // No lot overlaps a building's footprint.
        for (const l of lots) for (const b of city) expect(Math.abs(l.z - b.z) >= (l.foot + b.foot) / 2).toBe(true);
        // One fits west of the kiosks at this size; the next begins the stretch east of them.
        expect(lots[0]!.x).toBeCloseTo(-21.4);
        expect(lots[1]!.x).toBeCloseTo(17.4);
    });

    it('regression: a ghost that targets a file stands in front of that file\'s building, and no two lots overlap', () => {
        const city = [building(0, 0), building(25, 0)];
        const lots = capabilityLots({ buildings: city }, [{ id: 'health', at: 25 }, { id: 'rate' }, { id: 'error', at: 25 }]);
        expect(lots.find((l) => l.id === 'health')!.x).toBe(25);
        const xs = lots.map((l) => l.x).sort((a, b) => a - b);
        for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(lots[0]!.foot * 2);
    });

    it('regression: on a site with no buildings yet they stand in the same row, not on the HQ', () => {
        const lots = capabilityLots({ buildings: [] }, [{ id: 'health' }, { id: 'rate' }]);
        expect(lots[0]!.x).toBeCloseTo(-22);
        // As near to the first as the row goes: against the kiosks' ground.
        expect(lots[1]!.x).toBeCloseTo(-17.2);
        for (const l of lots) expect(l.z).toBeCloseTo(26.8);
    });

    it('regression: more than the row has room for all stand smaller, and none overlaps another', () => {
        const lots = capabilityLots({ buildings: [building(0, 0, 3.6)] }, Array.from({ length: 30 }, (_, i) => ({ id: `m${i}` })));
        expect(lots).toHaveLength(30);
        expect(lots[0]!.foot).toBeLessThan(3.6);
        const xs = lots.map((l) => l.x).sort((a, b) => a - b);
        for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(lots[0]!.foot * 2 - 1e-6);
    });

    it('regression: draws each ghost\'s twelve edges dashed (the mockup\'s 0.35 dash), round the same shell', () => {
        const out: number[] = [];
        writeGhostEdges(capabilityLots({ buildings: [] }, [{ id: 'health' }])[0]!, out);
        expect(out).toHaveLength(12 * 6);
        expect(Math.max(...out.filter((_, i) => i % 3 === 1))).toBe(LOT_HEIGHT);
        expect(GHOST_DASH).toBe(0.35);
    });
});
