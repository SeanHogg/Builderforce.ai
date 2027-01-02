/** regression: a session nobody placed stays where it stands, whoever is added, deleted, resized, entered or placed, and after a reload. */
import { describe, expect, it, vi } from 'vitest';
import { SESSION_AREA_MAX, areasOverlap, type FixedSite, type SessionAreaRect } from '@builderforce/creation-canvas-contract';

/** A small world of its own: an island with a lake and one town. */
vi.mock('../terrain/worldTerrain', () => ({
    WORLD_BOUNDS: { x: -100, y: -100, w: 200, h: 200 },
    isDryLand: (x: number, z: number) => !(x > 60 && z > 60),
    fixedSites: () => [{ id: 'town', name: 'Make town', site: 'town', rect: { x: -20, y: -20, w: 40, h: 40 } }],
}));

import { groundRefusal, laySessions, mergedAreaPlan, sessionObstacles, type HeldGround, type SessionToLay } from './sessionGround';

const at = (second: number) => new Date(Date.UTC(2027, 0, 1, 0, 0, second)).toISOString();
const many = (count: number, objectCount = 0): SessionToLay[] =>
    Array.from({ length: count }, (_, i) => ({ id: `s${i}`, title: `S${i}`, createdAt: at(i), worldArea: null, objectCount, extent: null }));

/** A World on the page: each time it lays the ground it hands back what the last time gave. */
function world() {
    let held = new Map<string, HeldGround>();
    return {
        lay(rows: readonly SessionToLay[], entered: string[] = [], sites?: readonly FixedSite[]): Record<string, SessionAreaRect> {
            const laid = laySessions(rows.map((row) => { const seat = held.get(row.id); return seat ? { ...row, held: seat } : row; }), [], new Set(entered), sites);
            held = new Map([...held, ...laid.flatMap(({ id, held: seat }) => (seat ? [[id, seat] as const] : []))]);
            return Object.fromEntries(laid.flatMap(({ id, stand }) => (stand.on === 'ground' ? [[id, stand.area]] : [])));
        },
        /** The page is loaded again: what the browser kept is all there is. */
        reload() { held = new Map(Object.entries(JSON.parse(JSON.stringify(Object.fromEntries(held))) as Record<string, HeldGround>)); },
    };
}
const without = (areas: Record<string, SessionAreaRect>, ...ids: string[]) => Object.fromEntries(Object.entries(areas).filter(([id]) => !ids.includes(id)));

describe('a session nobody placed stays where it is', () => {
    it('regression: when one is added, and when one is deleted', () => {
        const ground = world(), before = ground.lay(many(20));
        expect(without(ground.lay(many(21)), 's20')).toEqual(before);
        const left = many(21).filter(({ id }) => id !== 's0' && id !== 's7');
        expect(without(ground.lay(left), 's20')).toEqual(without(before, 's0', 's7'));
        ground.reload();
        expect(without(ground.lay(left), 's20')).toEqual(without(before, 's0', 's7'));
    });

    it('regression: when another is entered and needs more ground, and when it is left again', () => {
        const ground = world(), before = ground.lay(many(20));
        const opened = many(20).map((row) => (row.id === 's4' ? { ...row, size: { w: 39, h: 31 } } : row)), inside = ground.lay(opened, ['s4']);
        expect(inside.s4).toMatchObject({ w: 39, h: 31 });
        expect(without(inside, 's4')).toEqual(without(before, 's4'));
        expect(ground.lay(opened)).toEqual(inside);
    });

    it('regression: when a person places or resizes another, as near as its edge', () => {
        const ground = world(), before = ground.lay(many(20)), area = { ...before.s3!, hue: 1 };
        const rows = many(20).map((row) => (row.id === 's3' ? { ...row, worldArea: { ...area, w: area.w + 1 } } : row));
        expect(without(ground.lay(rows), 's3')).toEqual(without(before, 's3'));
    });

    it('regression: on ground that is full, entering a session that finds no room moves nobody', () => {
        const ground = world(), before = ground.lay(many(150, 6));
        const opened = many(150, 6).map((row) => (row.id === 's9' ? { ...row, size: { w: 90, h: 90 } } : row));
        expect(without(ground.lay(opened, ['s9']), 's9')).toEqual(without(before, 's9'));
        expect(ground.lay(many(150, 6)).s8).toEqual(before.s8);
    });

    it('regression: when a town is moved, which moves only the sessions it is put on', () => {
        const ground = world(), before = ground.lay(many(20)), { x, y } = before.s3!;
        const town: FixedSite = { id: 'town', name: 'Make town', site: 'town', rect: { x, y, w: 14, h: 10 } };
        const after = ground.lay(many(20), [], [town]), under = Object.keys(before).filter((id) => areasOverlap(before[id]!, town.rect));
        expect(under).toContain('s3');
        expect(without(after, ...under)).toEqual(without(before, ...under));
        for (const area of Object.values(after)) expect(groundRefusal(area, sessionObstacles([], [], [town]))).toBeNull();
        // Where the town stood is open now.
        expect(groundRefusal({ x: -7, y: -5, w: 14, h: 10 }, sessionObstacles([], [], [town]))).toBeNull();
        expect(groundRefusal({ x: -7, y: -5, w: 14, h: 10 }, sessionObstacles([]))).toMatchObject({ reason: 'taken', by: { id: 'town' } });
    });

    it('the same answer comes back when it is asked again with what it gave', () => {
        const ground = world(), before = ground.lay(many(60, 12));
        expect(ground.lay(many(60, 12))).toEqual(before);
    });

    it('a new one takes its own seat and covers nobody', () => {
        const ground = world();
        ground.lay(many(30));
        const areas = Object.values(ground.lay(many(40)));
        expect(areas).toHaveLength(40);
        areas.forEach((area, i) => {
            expect(groundRefusal(area, sessionObstacles([]))).toBeNull();
            for (const next of areas.slice(i + 1)) expect(areasOverlap(area, next)).toBe(false);
        });
    });
});

describe('the ground of two sessions made one', () => {
    const first = { x: 30, y: 0, w: 14, h: 10 }, town = sessionObstacles([]);

    it('is one boundary round neighbours, and neither moves', () => {
        expect(mergedAreaPlan(first, { x: 46, y: 0, w: 14, h: 10 }, town)).toEqual({ area: { x: 30, y: 0, w: 30, h: 10 }, moves: [] });
    });

    it('brings the second beside the first when they stand apart', () => {
        const plan = mergedAreaPlan(first, { x: -90, y: -90, w: 14, h: 10 }, town)!;
        expect(plan.moves.map(({ of }) => of)).toEqual(['second']);
        expect(plan.area.w * plan.area.h).toBe(280);
        expect(groundRefusal(plan.area, town)).toBeNull();
    });

    it('moves both where there is no room beside the first', () => {
        const fence = sessionObstacles([
            { id: 'n', title: 'N', area: { x: 20, y: -10, w: 34, h: 10 } }, { id: 's', title: 'S', area: { x: 20, y: 10, w: 34, h: 10 } },
            { id: 'e', title: 'E', area: { x: 44, y: 0, w: 10, h: 10 } },
        ]);
        const plan = mergedAreaPlan(first, { x: -90, y: -90, w: 14, h: 10 }, fence)!;
        expect(plan.moves.map(({ of }) => of)).toEqual(['first', 'second']);
        expect(groundRefusal(plan.area, fence)).toBeNull();
        // The first goes as far as its boundary does, so its objects stay in it.
        const [move] = plan.moves;
        expect(first.x + move!.dx).toBeGreaterThanOrEqual(plan.area.x);
        expect(first.y + move!.dy).toBeGreaterThanOrEqual(plan.area.y);
    });

    it('is never larger than one session may be, and null where nothing has room', () => {
        const wide = { x: -90, y: -90, w: 90, h: 10 }, plan = mergedAreaPlan(wide, { x: 5, y: -90, w: 60, h: 10 }, town)!;
        expect(plan.area.w).toBeLessThanOrEqual(SESSION_AREA_MAX);
        const all = sessionObstacles([], [{ x: -100, y: -100, w: 100, h: 200 }, { x: 0, y: -100, w: 100, h: 100 }, { x: 0, y: 11, w: 100, h: 89 }]);
        expect(mergedAreaPlan(first, { x: 80, y: 0, w: 14, h: 10 }, [...all, { id: 'm', name: 'M', rect: { x: 44, y: 0, w: 36, h: 10 } }])).toBeNull();
    });
});
