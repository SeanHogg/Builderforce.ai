import { describe, expect, it, vi } from 'vitest';
import { SESSION_AREA_MIN, SESSION_AREA_SIZE, areasOverlap, type PlacedSessionArea } from '@builderforce/creation-canvas-contract';
import { RESIZE_SIDES } from '../../stage/world/field/resizeSides';

/** A small world of its own: dry land all over, with one town in the middle. */
vi.mock('../../stage/world/terrain/worldTerrain', () => ({
    WORLD_BOUNDS: { x: -100, y: -100, w: 200, h: 200 },
    isDryLand: () => true,
    fixedSites: () => [{ id: 'run', name: 'Run', site: 'town', rect: { x: -20, y: -20, w: 40, h: 40 } }],
}));

import type { WorldSessionEntry } from './worldSessions';
import { managedSessions } from './managedSessions.test-util';
import { SNAP, aimAt, aimDrawn, aimResized, canMerge, inHand, inTheWayOf, middleOf, planSessionMerge, selvesOf, standingOf } from './sessionMoves';

const area = (x: number, y: number, hue = 20): PlacedSessionArea => ({ x, y, w: 14, h: 10, hue });
const on = (at: PlacedSessionArea): Partial<WorldSessionEntry> => ({ stand: { on: 'ground', auto: false, area: at } });
/** Plan and Launch with open ground between them. */
const apart = (first = area(30, 0), second = area(60, 0, 200)) => managedSessions({ 1: on(first), 2: on(second) });
const side = (id: string) => RESIZE_SIDES.find((one) => one.id === id)!;

describe('the session in hand', () => {
    it('stands with its middle where a person points, when that ground is open', () => {
        expect(aimAt({ x: 50, z: 50 }, SESSION_AREA_SIZE, inTheWayOf(apart(), []))).toEqual({ area: { x: 43, y: 45, w: 14, h: 10 }, refusal: null });
    });

    it('regression: goes to the nearest open ground beside what it would cover, and says why when there is none near', () => {
        const obstacles = inTheWayOf(apart(), []), near = aimAt({ x: 27, z: 30 }, SESSION_AREA_SIZE, [...obstacles, { id: 'x', name: 'X', rect: { x: 32, y: 25, w: 4, h: 10 } }]);
        expect(near.refusal).toBeNull();
        expect(near.area.x + near.area.w).toBeLessThanOrEqual(32);
        expect(Math.hypot(near.area.x - 20, near.area.y - 25)).toBeLessThanOrEqual(SNAP);
        expect(aimAt({ x: 0, z: 0 }, SESSION_AREA_SIZE, obstacles)).toMatchObject({ area: { x: -7, y: -5 }, refusal: { reason: 'taken', by: { id: 'run' } } });
        expect(aimAt({ x: 37, z: 5 }, { w: 60, h: 60 }, obstacles, 1).refusal).not.toBeNull();
    });

    it('is not in its own way, and every other one is', () => {
        const sessions = apart();
        expect(inTheWayOf(sessions, selvesOf({ kind: 'move', id: '1' })).map(({ id }) => id)).toEqual(['run', '2']);
        expect(inTheWayOf(sessions, selvesOf({ kind: 'place', title: 'New', hue: 1 })).map(({ id }) => id)).toEqual(['run', '1', '2']);
    });

    it('regression: is as large as it was; one that is off the ground comes back as a new one is', () => {
        const sessions = apart();
        expect(inHand({ kind: 'move', id: '1' }, sessions)).toMatchObject({ title: 'Plan', hue: 20, size: { w: 14, h: 10 } });
        expect(inHand({ kind: 'move', id: '3' }, sessions)).toMatchObject({ title: 'Old', size: SESSION_AREA_SIZE, area: null });
        expect(inHand({ kind: 'resize', id: '3' }, sessions)).toBeNull();
        expect(inHand({ kind: 'move', id: 'gone' }, sessions)).toBeNull();
        expect(standingOf(sessions, '3')).toBeNull();
    });
});

describe('an area that is drawn', () => {
    it('reaches from corner to corner whichever way it is drawn, and is never under the least', () => {
        expect(aimDrawn({ x: 50, z: 50 }, { x: 70, z: 62 }, [])).toEqual({ area: { x: 50, y: 50, w: 20, h: 12 }, refusal: null });
        expect(aimDrawn({ x: 70, z: 62 }, { x: 50, z: 50 }, []).area).toEqual({ x: 50, y: 50, w: 20, h: 12 });
        expect(aimDrawn({ x: 50, z: 50 }, { x: 49, z: 51 }, []).area).toEqual({ x: 50 - SESSION_AREA_MIN.w, y: 50, ...SESSION_AREA_MIN });
    });

    it('regression: over something it is refused with what that is', () => {
        expect(aimDrawn({ x: 22, z: 0 }, { x: 40, z: 12 }, inTheWayOf(apart(), [])).refusal).toMatchObject({ reason: 'taken', by: { name: 'Plan' } });
    });
});

describe('a handle that is dragged', () => {
    it('regression: stops at the first thing in its way and names it', () => {
        const aim = aimResized(area(30, 0), side('e'), 40, 0, inTheWayOf(apart(), ['1']));
        expect(aim.stoppedBy).toMatchObject({ reason: 'taken', by: { name: 'Launch' } });
        expect(aim.area.x).toBe(30);
        expect(aim.area.x + aim.area.w).toBeGreaterThan(59);
        expect(aim.area.x + aim.area.w).toBeLessThan(60.02);
    });

    it('moves only its own sides, and stops at the least size', () => {
        expect(aimResized(area(30, 0), side('nw'), -4, -3, [])).toEqual({ area: { x: 26, y: -3, w: 18, h: 13 }, refusal: null, stoppedBy: null });
        expect(aimResized(area(30, 0), side('e'), -40, 0, []).area).toEqual({ x: 30, y: 0, w: SESSION_AREA_MIN.w, h: 10 });
    });
});

describe('two sessions as one', () => {
    it('regression: neighbours get one boundary round both where they stand, in the colour that is kept', () => {
        const plan = planSessionMerge(apart(area(30, 0), area(45, 0, 200)), ['1', '2'], '2')!;
        expect(plan).toMatchObject({ how: { kind: 'around' }, area: { x: 30, y: 0, w: 29, h: 10, hue: 200 }, kept: { id: '2' } });
    });

    it('regression: the one the person is in keeps its id, whichever name is kept', () => {
        for (const keep of ['1', '2']) expect(planSessionMerge(apart(), ['2', '1'], keep)).toMatchObject({ target: { id: '1' }, source: { id: '2' }, kept: { id: keep } });
        expect(planSessionMerge({ ...apart(), entered: null }, ['1', '2'], '2')).toMatchObject({ target: { id: '2' }, source: { id: '1' } });
    });

    it('regression: with ground between them the second moves beside the first, and the outline covers nobody', () => {
        const sessions = apart(), plan = planSessionMerge(sessions, ['1', '2'], '1')!;
        expect(plan.how).toMatchObject({ kind: 'beside', moved: { id: '2' }, other: { id: '1' } });
        for (const { rect } of inTheWayOf(sessions, ['1', '2'])) expect(areasOverlap(plan.area, rect)).toBe(false);
        expect(middleOf(plan.area).x).toBeLessThan(60);
    });

    it('regression: only two that stand on the ground, are in the workspace and may be changed can be merged', () => {
        const may = (patch: Partial<WorldSessionEntry>) => canMerge(managedSessions({ 2: patch }).list[1]!);
        expect([may({}), may({ canEdit: false }), may({ onDevice: true }), may({ stand: { on: 'off' } })]).toEqual([true, false, false, false]);
        expect(planSessionMerge(apart(), ['1', '3'], '1')).toBeNull();
        expect(planSessionMerge(apart(), ['1', '1'], '1')).toBeNull();
    });
});
