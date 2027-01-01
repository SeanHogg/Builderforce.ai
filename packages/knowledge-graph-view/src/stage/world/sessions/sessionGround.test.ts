import { beforeEach, describe, expect, it, vi } from 'vitest';
import { areasOverlap } from '@builderforce/creation-canvas-contract';

/** A small world of its own, so the rule is tested and not today's map: an island with a lake and one town. */
vi.mock('../terrain/worldTerrain', () => ({
    WORLD_BOUNDS: { x: -100, y: -100, w: 200, h: 200 },
    isDryLand: (x: number, z: number) => !(x > 60 && z > 60),
    fixedSites: () => [{ id: 'town', name: 'Make town', rect: { x: -20, y: -20, w: 40, h: 40 } }],
}));

import { boardRectToGround } from '../field/boardGround';
import { autoSize, boardOriginIn, clampResize, groundRefusal, laySessions, nearestSpot, sessionAt, sessionObstacles, type SessionToLay } from './sessionGround';

const session = (id: string, patch: Partial<SessionToLay> = {}): SessionToLay =>
    ({ id, title: `Session ${id}`, createdAt: `2027-01-01T00:00:0${id.length}.000Z`, worldArea: null, objectCount: 0, extent: null, ...patch });
const other = { id: 'b', title: 'Order discounts', area: { x: 30, y: 0, w: 14, h: 10 } };
let obstacles = sessionObstacles([other]);
beforeEach(() => { obstacles = sessionObstacles([other]); });

describe('may a session stand here', () => {
    it('on open, dry ground it may; touching a neighbour is not covering it', () => {
        expect(groundRefusal({ x: 44, y: 0, w: 14, h: 10 }, obstacles)).toBeNull();
    });

    it('not over another session, a town, water or the world\'s edge, and it says which', () => {
        expect(groundRefusal({ x: 40, y: 5, w: 14, h: 10 }, obstacles)).toMatchObject({ reason: 'taken', by: { id: 'b', name: 'Order discounts' } });
        expect(groundRefusal({ x: 10, y: 10, w: 14, h: 10 }, obstacles)).toMatchObject({ reason: 'taken', by: { name: 'Make town' } });
        expect(groundRefusal({ x: 55, y: 55, w: 14, h: 10 }, obstacles)).toEqual({ reason: 'water' });
        expect(groundRefusal({ x: 90, y: 0, w: 14, h: 10 }, obstacles)).toEqual({ reason: 'edge' });
    });

    it('a session this person is not in blocks without a name', () => {
        const hidden = sessionObstacles([], [{ x: 50, y: 0, w: 10, h: 10 }]);
        expect(groundRefusal({ x: 45, y: 0, w: 14, h: 10 }, hidden)).toMatchObject({ reason: 'taken', by: { name: null } });
    });
});

describe('the nearest spot', () => {
    it('is the spot itself when it is free', () => {
        const free = { x: 60, y: -50, w: 14, h: 10 };
        expect(nearestSpot(free, obstacles)).toBe(free);
    });

    it('moves just clear of what is in the way, and keeps the size', () => {
        const spot = nearestSpot({ x: 40, y: 0, w: 14, h: 10 }, obstacles)!;
        expect(groundRefusal(spot, obstacles)).toBeNull();
        expect(spot).toMatchObject({ w: 14, h: 10 });
        expect(Math.hypot(spot.x - 40, spot.y)).toBeLessThanOrEqual(5);
    });

    it('is null when nothing in reach fits', () => {
        expect(nearestSpot({ x: -10, y: -10, w: 14, h: 10 }, obstacles, 3)).toBeNull();
    });
});

describe('a resize', () => {
    const from = { x: 50, y: 0, w: 10, h: 10 };

    it('goes all the way over open ground', () => {
        expect(clampResize(from, { ...from, w: 30 }, obstacles)).toEqual({ area: { ...from, w: 30 }, stoppedBy: null });
    });

    it('stops at the first thing in its way and names it', () => {
        // Dragged west over Order discounts, whose east edge is at 44, and on into the town.
        const { area, stoppedBy } = clampResize(from, { x: 0, y: 0, w: 60, h: 10 }, obstacles);
        expect(stoppedBy).toMatchObject({ reason: 'taken', by: { name: 'Order discounts' } });
        expect(area.x).toBeGreaterThanOrEqual(44);
        expect(area.x).toBeLessThan(44.1);
        expect(area.x + area.w).toBeCloseTo(60);
    });

    it('never goes under the least size, and the far side stays put', () => {
        expect(clampResize(from, { x: 59, y: 0, w: 1, h: 10 }, obstacles).area).toEqual({ x: 54, y: 0, w: 6, h: 10 });
    });
});

describe('sessions nobody placed', () => {
    const rows = [session('ccc'), session('a'), session('bb', { objectCount: 30 })];

    it('stand the same whatever order the list comes in, oldest first', () => {
        const laid = (list: SessionToLay[]) => Object.fromEntries(laySessions(list).map(({ id, stand }) => [id, stand]));
        expect(laid(rows)).toEqual(laid([...rows].reverse()));
    });

    it('cover neither each other, a placed session, hidden ground, a town nor water', () => {
        const many = Array.from({ length: 40 }, (_, i) => session(`s${i}`, { createdAt: `2027-01-01T00:00:${String(i).padStart(2, '0')}.000Z`, objectCount: i }));
        const placed = session('placed', { worldArea: { x: 62, y: 0, w: 14, h: 10, hue: 20 } });
        const hidden = { x: 62, y: 12, w: 14, h: 10 };
        const areas = laySessions([...many, placed], [hidden]).flatMap(({ stand }) => (stand.on === 'ground' ? [stand.area] : []));
        expect(areas).toHaveLength(41);
        areas.forEach((area, i) => {
            expect(groundRefusal(area, sessionObstacles([], [hidden]))).toBeNull();
            for (const next of areas.slice(i + 1)) expect(areasOverlap(area, next)).toBe(false);
        });
    });

    it('a stored area and one taken off the ground are kept as they are', () => {
        const area = { x: 62, y: 0, w: 14, h: 10, hue: 20 };
        const [here, off] = laySessions([session('here', { worldArea: area }), session('off', { worldArea: { off: true } })]);
        expect(here!.stand).toEqual({ on: 'ground', auto: false, area });
        expect(off!.stand).toEqual({ on: 'off' });
    });

    it('a full world says so instead of stacking them', () => {
        const everywhere = [{ x: -100, y: -100, w: 200, h: 200 }];
        expect(laySessions([session('a')], everywhere)[0]!.stand).toEqual({ on: 'full' });
    });
});

describe('objects and their session', () => {
    it('an object belongs to the session its centre stands in', () => {
        const sessions = [{ id: 'a', area: { x: 0, y: 0, w: 10, h: 10 } }, { id: 'b', area: { x: 10, y: 0, w: 10, h: 10 } }, { id: 'off', area: null }];
        expect(sessionAt({ x: 9.9, z: 5 }, sessions)).toBe('a');
        expect(sessionAt({ x: 10, z: 5 }, sessions)).toBe('b');
        expect(sessionAt({ x: 40, z: 5 }, sessions)).toBeNull();
    });

    it('regression: a board\'s objects stand inside their session\'s area, wherever on the board they are', () => {
        const extent = { minX: -1200, minY: 800, maxX: 600, maxY: 2000 };
        const area = { x: 62, y: -40, ...autoSize({ objectCount: 2, extent }) };
        const origin = boardOriginIn(area, extent);
        for (const [x, y] of [[extent.minX, extent.minY], [extent.maxX, extent.maxY]] as const) {
            const at = boardRectToGround({ x, y, width: 300, height: 240 }, origin);
            expect(at.x - at.width / 2).toBeGreaterThanOrEqual(area.x);
            expect(at.z - at.depth / 2).toBeGreaterThanOrEqual(area.y);
            expect(at.x + at.width / 2).toBeLessThanOrEqual(area.x + area.w);
            expect(at.z + at.depth / 2).toBeLessThanOrEqual(area.y + area.h);
        }
    });
});
