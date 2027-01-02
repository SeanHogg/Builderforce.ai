/** regression: a session whose stored ground a town has grown over stands beside it, and what is stored is left alone. */
import { describe, expect, it, vi } from 'vitest';
import { areasOverlap, type FixedSite } from '@builderforce/creation-canvas-contract';

/** A small world of its own: an island with one town. */
vi.mock('../terrain/worldTerrain', () => ({
    WORLD_BOUNDS: { x: -100, y: -100, w: 200, h: 200 },
    isDryLand: () => true,
    fixedSites: () => [{ id: 'run', name: 'Run', site: 'town', rect: { x: -20, y: -20, w: 40, h: 40 } }],
}));

import { groundRefusal, laySessions, sessionObstacles, type SessionToLay } from './sessionGround';

const session = (id: string, createdAt: string, worldArea: SessionToLay['worldArea']): SessionToLay =>
    ({ id, title: id, createdAt, worldArea, objectCount: 0, extent: null });
const areaOf = (laid: ReturnType<typeof laySessions>, id: string) => {
    const stand = laid.find((row) => row.id === id)!.stand;
    if (stand.on !== 'ground') throw new Error(`${id} has no ground`);
    return stand.area;
};

/** Placed beside the town as it was: its west edge is now under it. */
const UNDER = { x: 17, y: 0, w: 14, h: 10, hue: 20 };

describe('a stored area on ground that is closed now', () => {
    it('regression: is shown on the nearest free ground with its size and colour, and the stored one is not changed', () => {
        const row = Object.freeze(session('a', '1', Object.freeze({ ...UNDER }))), laid = laySessions([row]), area = areaOf(laid, 'a');
        expect(laid[0]!.stand).toMatchObject({ auto: false, area: { w: 14, h: 10, hue: 20 } });
        expect(groundRefusal(area, sessionObstacles([]))).toBeNull();
        expect(Math.hypot(area.x - UNDER.x, area.y - UNDER.y)).toBeLessThanOrEqual(6);
        expect(laid[0]!.worldArea).toEqual(UNDER);
        expect(laid[0]!.held).toBeUndefined();
    });

    it('regression: covers no other session, whether placed, hidden or also moved aside, in whatever order the list comes', () => {
        const rows = [
            session('a', '1', UNDER), session('b', '2', { ...UNDER, y: 4 }), session('c', '3', { x: 31, y: 0, w: 14, h: 10, hue: 1 }),
            ...Array.from({ length: 8 }, (_, i) => session(`s${i}`, `4${i}`, null)),
        ];
        const hidden = { x: 21, y: 12, w: 10, h: 10 }, laid = laySessions(rows, [hidden]);
        expect(areaOf(laid, 'c')).toBe(rows[2]!.worldArea);
        const areas = rows.map(({ id }) => areaOf(laid, id));
        areas.forEach((area, i) => {
            expect(groundRefusal(area, sessionObstacles([], [hidden]))).toBeNull();
            for (const next of areas.slice(i + 1)) expect(areasOverlap(area, next)).toBe(false);
        });
        const back = laySessions([...rows].reverse(), [hidden]);
        for (const { id } of rows) expect(areaOf(back, id)).toEqual(areaOf(laid, id));
    });

    it('regression: once moved it stands where it was put, and it goes back by itself when its own ground is open again', () => {
        const put = { ...UNDER, x: 40 };
        expect(areaOf(laySessions([session('a', '1', put)]), 'a')).toBe(put);
        const elsewhere: FixedSite[] = [];
        expect(areaOf(laySessions([session('a', '1', UNDER)], [], new Set(), elsewhere), 'a')).toEqual(UNDER);
    });

    it('with no free ground left it says so', () => {
        expect(laySessions([session('a', '1', UNDER)], [{ x: -100, y: -100, w: 200, h: 200 }])[0]!.stand).toEqual({ on: 'full' });
    });
});
