/** What a World file would change here: by id, on this ground, in an order that leaves room, and everything else named with its reason. */
import { describe, expect, it, vi } from 'vitest';
import { groundSettled, HQ_THING, patchedLayout, readWorldLayoutPatch, type PlacedSessionArea, type WorldLayout, type WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import type { TwinWorld } from '@builderforce/stage3d/models';
import type { RoomSurroundings } from '../../../roomDesigner/roomDesignerTypes';
import { areaOf, managedSessions } from '../../../viewSpec/sessions/managedSessions.test-util';
import { COPY, GROUND, object } from '../build/buildHand.test-util';
import { KIOSK as KIOSK_SIZE } from '../kiosk/kioskLayout';
import { sceneryPlan } from '../terrain/sceneryPlan';
import { isEmptyPlan, type ArrangePlan } from './arrangement';
import { arrangePlan } from './arrangePlan';
import { GroundAhead } from './groundAhead';
import { fileOf, KIOSK, MAIL, PLAN, worldHere, worldPlaces } from './worldFile.test-util';

const { one, two } = GROUND, side = KIOSK_SIZE.width;
const SECOND = areaOf(managedSessions(), '2');
const onGround = (area: PlacedSessionArea) => ({ stand: { on: 'ground' as const, auto: false, area } });
/** The second session made narrower, which leaves room for a kiosk beside it. */
const NARROW: PlacedSessionArea = { ...SECOND, w: SECOND.w - 4 };
const BESIDE = { x: groundSettled(SECOND.x + SECOND.w - 2), z: groundSettled(SECOND.y + SECOND.h / 2), w: side, d: side };
const pine = sceneryPlan().pines[0]!, other = sceneryPlan().pines[1]!;
const CHANGED: Partial<WorldLayout> = {
    things: { [KIOSK]: BESIDE },
    scenery: { [pine.id]: { off: true }, [other.id]: { dx: groundSettled(two.x - other.x), dz: groundSettled(two.z - other.z) } },
    decor: { 'd-1': { kind: 'lamp', x: groundSettled(two.x), z: groundSettled(two.z - 3) }, 'd-2': { kind: 'path', x: groundSettled(two.x - 4), z: groundSettled(two.z), turned: true } },
};
const moved = () => worldPlaces().map((row) => (row.id === PLAN ? object(PLAN, row.title, one.x - 3, one.z + 1, {}, { landmark: 'card' }) : row));
/** The World as it was when the file was written. */
const then = () => worldHere({ layout: CHANGED, sessions: managedSessions({ 2: onGround(NARROW) }), places: moved() });

/** The World after a host did all of a plan. */
function arranged(here: RoomSurroundings, { steps, objects }: ArrangePlan): RoomSurroundings {
    let layout = here.layout!;
    const stands: Record<string, ReturnType<typeof onGround>> = {};
    for (const step of steps) {
        if (step.kind === 'layout') layout = patchedLayout(layout, step.patch);
        else if (!('off' in step.area)) stands[step.id] = onGround(step.area);
    }
    const places = here.places.map((row) => {
        const to = objects.moves.find(({ id }) => id === row.id);
        return to ? { ...row, object: { ...row.object!, x: to.x, z: to.z } } : row;
    });
    return { ...here, layout, places, sessions: managedSessions(stands) };
}
const layoutIn = ({ steps }: ArrangePlan): WorldLayoutPatch[] => steps.flatMap((step) => (step.kind === 'layout' ? [step.patch] : []));
const fileWith = (layout: Partial<WorldLayout>, more: Partial<TwinWorld> = {}): TwinWorld => { const file = fileOf(worldHere()); return { ...file, layout: { ...file.layout, ...layout }, ...more }; };
/** A World without sessions, so all of its ground is free. */
const open = (more: Parameters<typeof worldHere>[0] = {}) => worldHere({ sessions: undefined, ...more });

describe('a World arranged like its file', () => {
    it('regression: is the World the file was written of: ids, places, sizes, turns and scenery', () => {
        const file = fileOf(then()), here = worldHere(), plan = arrangePlan(here, file);
        expect(plan.left).toEqual([]);
        expect(plan.changes).toEqual({ thing: 1, landscape: 4, session: 1, object: 1 });
        const after = fileOf(arranged(here, plan));
        expect(after).toEqual(file);
        expect(isEmptyPlan(arrangePlan(arranged(here, plan), file))).toBe(true);
    });

    it('regression: a session makes room before the thing that goes there', () => {
        const { steps } = arrangePlan(worldHere(), fileOf(then()));
        const shrinks = steps.findIndex((step) => step.kind === 'session'), goes = steps.findIndex((step) => step.kind === 'layout' && step.patch.things?.[KIOSK]);
        expect(shrinks).toBeGreaterThanOrEqual(0);
        expect(goes).toBeGreaterThan(shrinks);
    });

    it('regression: what was put down here since is taken away, and what was moved here goes back', () => {
        const here = open({ layout: CHANGED }), plan = arrangePlan(here, fileOf(open()));
        expect(layoutIn(plan)).toEqual([{ things: { [KIOSK]: null }, scenery: { [pine.id]: null, [other.id]: null }, decor: { 'd-1': null, 'd-2': null } }]);
        expect(plan.takenAway).toBe(2);
    });

    it('changes nothing where everything stands so already', () => {
        const plan = arrangePlan(worldHere(), fileOf(worldHere()));
        expect(isEmptyPlan(plan)).toBe(true);
        expect(plan).toMatchObject({ steps: [], objects: { resizes: [], moves: [] }, left: [] });
    });
});

describe('what stays as it is', () => {
    const LOST = { [KIOSK.replace('insights', 'gone')]: { x: two.x, z: two.z, w: side, d: side }, 'building:repo/a.ts': { x: 30, z: -30, w: 1, d: 1 } };

    it('regression: what is not here any more is named as the file calls it, and nothing is made of it', () => {
        const [kiosk] = Object.keys(LOST), file = fileWith({ things: LOST, scenery: { 'pine:99999': { off: true } } }, { names: { [kiosk!]: 'Old kiosk' } });
        const { steps, left } = arrangePlan(open(), { ...file, sessions: [{ id: 's-gone', area: { off: true } }], objects: { 'object:gone': { x: 1, z: 1, w: 2, d: 2 } } });
        expect(steps).toEqual([]);
        expect(left).toEqual(expect.arrayContaining([
            { part: 'thing', id: kiosk, name: 'Old kiosk', why: 'gone' }, { part: 'thing', id: 'building:repo/a.ts', name: null, why: 'city' },
            { part: 'landscape', id: 'pine:99999', name: null, why: 'gone' }, { part: 'session', id: 's-gone', name: null, why: 'goneSession' },
            { part: 'object', id: 'object:gone', name: null, why: 'notOnBoard' },
        ]));
    });

    it('regression: nothing is put on water or on another thing; each is listed with the reason', () => {
        const at = (x: number, z: number) => ({ x, z, w: side, d: side });
        const reasons = (here: RoomSurroundings, layout: Partial<WorldLayout>) => { const { steps, left } = arrangePlan(here, fileWith(layout)); return [layoutIn({ steps } as ArrangePlan), left.filter(({ part }) => part === 'thing' || part === 'landscape').map(({ name, why }) => [name, why])]; };
        expect(reasons(open(), { things: { [KIOSK]: at(3, 68) } })).toEqual([[], [['Insights', { said: COPY.groundWater }]]]);
        expect(reasons(open(), { things: { [KIOSK]: at(0, 0) } })).toEqual([[], [['Insights', { said: 'Overlaps HQ' }]]]);
        expect(reasons(open(), { scenery: { 'pier:0': { dx: 1, dz: 0 } } })).toEqual([[], [[null, { said: COPY.buildPier }]]]);
        expect(reasons(open(), { scenery: { 'boat:0': { dx: 0, dz: -40 } } })).toEqual([[], [[null, { said: COPY.buildBoat }]]]);
    });

    it('regression: one that may not stand does not hold the others back', () => {
        const plan = arrangePlan(open(), fileWith({ things: { [KIOSK]: { x: 3, z: 68, w: side, d: side } }, decor: CHANGED.decor! }));
        expect(layoutIn(plan)).toEqual([expect.objectContaining({ decor: CHANGED.decor })]);
        expect(plan.changes).toMatchObject({ thing: 0, landscape: 2 });
        expect(plan.left.filter(({ part }) => part === 'thing')).toHaveLength(1);
    });

    it('regression: a session the person may not move stays, and so does one on ground that is taken', () => {
        const file = fileOf(then()), closed = worldHere({ sessions: managedSessions({ 2: { canEdit: false } }) });
        expect(arrangePlan(closed, file).left).toContainEqual({ part: 'session', id: '2', name: 'Launch', why: 'notYours' });
        const onHq = { ...fileOf(worldHere()), sessions: [{ id: '2', area: { ...SECOND, x: -7, y: -5 } }] };
        expect(arrangePlan(worldHere(), onHq)).toMatchObject({ steps: [], left: expect.arrayContaining([{ part: 'session', id: '2', name: 'Launch', why: { said: 'Overlaps HQ' } }]) });
    });
});

describe('a step of much', () => {
    const lamp = (dx: number, dz = 0) => ({ kind: 'lamp' as const, x: groundSettled(two.x + dx), z: groundSettled(two.z + dz) });
    /** The file of a World in which no session was and nothing on a board: of one that has some, each that is not here is told of. */
    const landscapeFile = (decor: WorldLayout['decor']) => fileWith({ decor }, { sessions: [], objects: {} });

    it('regression: is written in parts a layout may hold, what is taken away first, and all of it is done', () => {
        const row = (name: string, count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`d-${name}${i}`, lamp((i % 11 - 5) * 0.65, (Math.floor(i / 11) - 4.5) * 0.65)]));
        const old = row('old', 110), fresh = row('new', 100), here = open({ layout: { decor: old } });
        const plan = arrangePlan(here, landscapeFile(fresh)), patches = layoutIn(plan);
        expect(patches).toHaveLength(2);
        for (const patch of patches) expect(readWorldLayoutPatch(patch)).not.toBeNull();
        expect(Object.entries(patches[0]!.decor!).filter(([, piece]) => piece === null).map(([id]) => id)).toEqual(Object.keys(old));
        expect(plan).toMatchObject({ left: [], takenAway: 110, changes: { landscape: 210 } });
        expect(patches.reduce(patchedLayout, here.layout!).decor).toEqual(fresh);
    });

    it('regression: one that only a refused one was in the way of is done', () => {
        const plan = arrangePlan(open({ layout: { decor: { 'd-0': lamp(0) } } }), landscapeFile({ 'd-0': lamp(0), 'd-x': lamp(0.8), 'd-y': lamp(0.4) }));
        expect(layoutIn(plan).map(({ decor }) => decor)).toEqual([{ 'd-x': lamp(0.8) }]);
        expect(plan.left.map(({ id, why }) => [id, why])).toEqual([['d-y', { said: COPY.buildOverlapsDecor }]]);
    });

    it('regression: of two that only lie on each other one is done', () => {
        const plan = arrangePlan(open(), landscapeFile({ 'd-x': lamp(0), 'd-y': lamp(0.4) }));
        expect(layoutIn(plan).map(({ decor }) => decor)).toEqual([{ 'd-y': lamp(0.4) }]);
        expect(plan.left.map(({ id, why }) => [id, why])).toEqual([['d-x', { said: COPY.buildOverlapsDecor }]]);
    });

    it('regression: the ground is read no more often for three that are refused than for one', () => {
        const read = vi.spyOn(GroundAhead.prototype, 'ground'), onWater = { x: 3, z: 68, w: side, d: side };
        const refusedOf = (ids: readonly string[]) => {
            read.mockClear();
            const { left } = arrangePlan(open(), fileWith({ things: Object.fromEntries(ids.map((id) => [id, onWater])) }));
            return { reads: read.mock.calls.length, why: left.filter(({ part }) => part === 'thing').map((one) => one.why) };
        };
        const single = refusedOf([KIOSK]), all = refusedOf([KIOSK, 'town:make', HQ_THING]), said = COPY.groundWater;
        expect([single.why, all.why]).toEqual([[{ said }], [{ said }, { said }, { said }]]);
        expect(all.reads).toBe(single.reads);
        read.mockRestore();
    });
});

describe('the objects of the open session', () => {
    const fileAt = (spots: TwinWorld['objects'], area: PlacedSessionArea = areaOf(managedSessions(), '1')): TwinWorld => ({ ...fileOf(worldHere()), sessions: [{ id: '1', area }], objects: spots });
    const spot = (x: number, z: number, w = 2, d = 2) => ({ x: groundSettled(x), z: groundSettled(z), w, d });

    it('regression: keep their place in the session, wherever the session stands', () => {
        const first = areaOf(managedSessions(), '1'), away = { ...first, x: first.x - 5 };
        const plan = arrangePlan(worldHere({ sessions: managedSessions({ 1: { canEdit: false } }) }), fileAt({ [PLAN]: spot(one.x - 8, one.z), [MAIL]: spot(one.x - 2, one.z + 1) }, away));
        expect(plan.objects.moves.map(({ id }) => id)).toEqual([MAIL]);
        expect(plan.objects.moves[0]!.x).toBeCloseTo(one.x + 3, 1);
        expect(plan.objects.moves[0]!.z).toBeCloseTo(one.z + 1, 1);
    });

    it('regression: get their size back where they may have another', () => {
        const places = worldPlaces().map((row) => (row.id === MAIL ? { ...row, object: { ...row.object!, resizable: { width: 1, depth: 1 } } } : row));
        const { objects } = arrangePlan(worldHere({ places }), fileAt({ [PLAN]: spot(one.x - 3, one.z), [MAIL]: spot(one.x + 3, one.z, 3, 3) }));
        expect(objects.moves).toEqual([]);
        expect(objects.resizes).toMatchObject([{ id: MAIL, width: 3, depth: 3 }]);
    });

    it('regression: a locked one, one of a session that is only looked at, and two that would lie on each other stay', () => {
        const locked = worldPlaces().map((row) => (row.id === PLAN ? { ...row, object: { ...row.object!, locked: true } } : row)), file = fileAt({ [PLAN]: spot(one.x - 3, one.z + 2) });
        const why = (here: RoomSurroundings, of = file) => arrangePlan(here, of).left.filter(({ part }) => part === 'object').map((left) => left.why);
        expect(why(worldHere({ places: locked }))).toEqual(['locked']);
        expect(why(worldHere({ editing: { editable: false, carried: () => [] } }))).toEqual(['boardReadOnly']);
        expect(why(worldHere(), fileAt({ [PLAN]: spot(one.x + 2.5, one.z) }))).toEqual([{ said: COPY.buildOverlapsObject }]);
    });

    it('regression: a long row in which each goes to the place of the next stays as soon as its last one does, and the ground is read no more often for it', () => {
        const LONG = 30, STEP = 0.2, at = (i: number) => groundSettled(one.x - 3 + i * STEP), id = (i: number) => `object:row-${i}`;
        const small = (name: string, i: number) => object(name, name, at(i), one.z, { width: 0.15, depth: 0.15 }, { landmark: 'card' });
        const row = Array.from({ length: LONG }, (_, i) => small(id(i), i)), file = fileAt(Object.fromEntries(row.map((_, i) => [id(i), spot(at(i + 1), one.z, 0.15, 0.15)])));
        const read = vi.spyOn(GroundAhead.prototype, 'ground');
        const free = arrangePlan(worldHere({ places: row }), file), once = read.mock.calls.length;
        expect(free.objects.moves.map((move) => move.id)).toEqual(row.map((_, i) => id(i)));
        expect(free.left.filter(({ part }) => part === 'object')).toEqual([]);

        const held = arrangePlan(worldHere({ places: [...row, small('object:rock', LONG)] }), file);
        expect(held.objects).toEqual({ resizes: [], moves: [] });
        expect(held.changes.object).toBe(0);
        expect(held.left.filter(({ part }) => part === 'object').map((left) => [left.id, left.why])).toEqual(row.map((_, i) => [id(LONG - 1 - i), { said: COPY.buildOverlapsObject }]));
        expect(read.mock.calls.length).toBe(once * 2);
        read.mockRestore();
    });

    it('regression: are left alone where the file does not say on what ground they stood', () => {
        const file = { ...fileAt({ [PLAN]: spot(one.x, one.z) }), sessions: [] };
        expect(arrangePlan(worldHere(), file).left).toEqual([{ part: 'object', id: PLAN, name: 'Launch plan', why: 'noGround' }]);
    });
});

it('regression: a building of the code city goes where the file has it while the city is on show', () => {
    const at = { x: groundSettled(two.x), z: groundSettled(two.z), w: 1, d: 1 }, id = 'building:repo/a.ts', city = [{ id, name: 'a.ts', ...at, key: id }];
    const plan = arrangePlan(open(), fileWith({ things: { [id]: { ...at, x: groundSettled(two.x + 2) } } }), city);
    expect(plan.left.filter(({ part }) => part === 'thing')).toEqual([]);
    expect(layoutIn(plan)[0]!.things).toEqual({ [id]: { ...at, x: groundSettled(two.x + 2) } });
});

it('regression: a building that was moved here goes back for a file that says nothing of it, and stays for one whose writer left the city out', () => {
    const id = 'building:repo/a.ts', at = { x: groundSettled(two.x), z: groundSettled(two.z), w: 1, d: 1 }, city = [{ id, name: 'a.ts', ...at, key: id }];
    const here = worldHere({ layout: { things: { [id]: { ...at, x: groundSettled(two.x + 2) } } } }), file = fileOf(worldHere());
    const touched = ({ steps, left }: ArrangePlan) => [...layoutIn({ steps } as ArrangePlan).flatMap(({ things }) => Object.keys(things ?? {})), ...left.map((one) => one.id)];
    expect(touched(arrangePlan(here, file, city))).toEqual([id]);
    expect(touched(arrangePlan(here, { ...file, cityLeftOut: true }, city))).toEqual([]);
});
