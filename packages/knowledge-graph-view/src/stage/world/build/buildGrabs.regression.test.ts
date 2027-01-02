/** regression: what a person takes hold of in Build, and what letting go writes. */
import { describe, expect, it } from 'vitest';
import { answered, areaOf, managedSessions } from '../../../viewSpec/sessions/managedSessions.test-util';
import { sceneryPlan } from '../terrain/sceneryPlan';
import { landscapeGrab, objectsGrab, pickedGround, pieceGrab, sessionGrab, thingGrab, type Grab } from './buildGrabs';
import { COPY, GROUND, buildTool, editingOf, handOf, object, settled } from './buildHand.test-util';

const { one, two } = GROUND;
const held = (grab: Grab | 'locked' | null): Grab => { if (!grab || grab === 'locked') throw new Error(`nothing in hand: ${grab}`); return grab; };

describe('objects', () => {
    const places = [object('object:a', 'A', one.x - 2, one.z), object('object:b', 'B', one.x + 2, one.z), object('object:l', 'Locked', one.x, one.z + 3, { locked: true })];

    it('regression: go through the board\'s own move, as one step, with all that a fenced area holds on the way', () => {
        const editing = editingOf([], { carried: () => ['object:b'] }), tool = buildTool(), grab = held(objectsGrab(handOf({ places, editing, tool }), ['object:a']));
        expect([...grab.lifted]).toEqual(['object:a', 'object:b']);
        expect(grab.at(0, 1)).toMatchObject({ reason: null, rects: [{ x: one.x - 2, z: one.z + 1 }, { x: one.x + 2, z: one.z + 1 }] });
        grab.drop(0, 1);
        expect(editing.move).toHaveBeenCalledExactlyOnceWith([{ id: 'object:a', x: one.x - 2, z: one.z + 1 }]);
        expect(tool.movedObjects).toHaveBeenCalledOnce();
        expect(tool.say).toHaveBeenLastCalledWith(null);
        expect(tool.change).not.toHaveBeenCalled();
    });

    it('regression: a locked one stays, and keeps what is in hand with it', () => {
        expect(objectsGrab(handOf({ places }), ['object:l'])).toBe('locked');
        expect(objectsGrab(handOf({ places }), ['object:a', 'object:l'])).toBe('locked');
    });

    it('regression: who may not edit the board takes hold of none, and neither does anybody of one that is gone', () => {
        expect(objectsGrab(handOf({ places, editing: editingOf([], { editable: false }) }), ['object:a'])).toBeNull();
        expect(objectsGrab(handOf({ places, editing: undefined }), ['object:a'])).toBeNull();
        expect(objectsGrab(handOf({ places }), ['object:gone'])).toBeNull();
    });

    it('regression: says so when one was put outside its session', () => {
        const tool = buildTool();
        held(objectsGrab(handOf({ places, tool }), ['object:a'])).drop(0, 60);
        expect(tool.say).toHaveBeenLastCalledWith(COPY.buildOutside);
    });

    it('regression: says so when any of several ends up outside, whichever was taken first', () => {
        const { x, w } = areaOf(managedSessions(), '1'), near = object('object:near', 'Near', x + 1.5, one.z), far = object('object:far', 'Far', x + w - 1.5, one.z);
        for (const ids of [['object:near', 'object:far'], ['object:far', 'object:near']]) {
            const tool = buildTool();
            held(objectsGrab(handOf({ places: [near, far], tool }), ids)).drop(3, 0);
            expect(tool.say).toHaveBeenLastCalledWith(COPY.buildOutside);
        }
    });
});

it('regression: a district takes along the buildings people moved in it, and no other', () => {
    const tool = buildTool(), at = { w: 6, d: 6, ...two }, building = (id: string) => ({ id, name: id, x: two.x, z: two.z, w: 1, d: 1, key: id, district: 'district:r/a' });
    const city = [{ id: 'district:r/a', name: 'a', ...at }, building('building:r/a/x'), building('building:r/a/y')];
    const hand = handOf({ tool, city, layout: { things: { 'building:r/a/x': { ...two, w: 1, d: 1 } } } });
    thingGrab(hand, hand.things.find(({ id }) => id === 'district:r/a')!).drop(2, -1);
    expect(tool.change).toHaveBeenCalledOnce();
    expect(settled(tool.change.mock.lastCall![0])).toEqual(settled({ things: {
        'district:r/a': { x: two.x + 2, z: two.z - 1, w: 6, d: 6 }, 'building:r/a/x': { x: two.x + 2, z: two.z - 1, w: 1, d: 1 },
    } }));
});

describe('the landscape', () => {
    const decor = { 'd-grass': { kind: 'grass', ...two }, 'd-pine': { kind: 'pine', ...two } } as const;

    it('regression: the smallest piece under the pointer is taken, and a click chooses it', () => {
        const tool = buildTool('landscape'), hand = handOf({ tool, layout: { decor } });
        held(landscapeGrab(hand, [], two)).click?.();
        expect(tool.pick).toHaveBeenLastCalledWith({ part: 'decor', id: 'd-pine' });
        held(landscapeGrab(hand, [], { x: two.x + 2.5, z: two.z })).drop(1, 0);
        expect(tool.change).toHaveBeenCalledWith({ decor: { 'd-grass': { kind: 'grass', x: two.x + 1, z: two.z } } });
        expect(landscapeGrab(hand, [], one)).toBeNull();
    });

    it('regression: a piece of the island that was moved before goes on from where it is now', () => {
        const pine = sceneryPlan().pines[0]!, tool = buildTool('landscape'), hand = handOf({ tool, layout: { scenery: { [pine.id]: { dx: 1, dz: 2 } } } });
        held(pieceGrab(hand, { part: 'scenery', id: pine.id }, [pine])).drop(3, 0);
        expect(tool.change).toHaveBeenCalledExactlyOnceWith({ scenery: { [pine.id]: { dx: 4, dz: 2 } } });
    });

    it('knows the ground of the chosen piece, and nothing of one that is gone', () => {
        const { layout } = handOf({ layout: { decor } }), boat = sceneryPlan().beach.find(({ id }) => id === 'boat:2')!;
        expect(settled(pickedGround({ part: 'decor', id: 'd-pine' }, layout, []))).toEqual(settled({ ...two, width: 2.2, depth: 2.2 }));
        expect(pickedGround({ part: 'scenery', id: 'boat:2' }, layout, [boat])).not.toBeNull();
        expect(pickedGround({ part: 'decor', id: 'd-gone' }, layout, [])).toBeNull();
        expect(pickedGround({ part: 'scenery', id: 'boat:2' }, layout, [])).toBeNull();
        expect(pieceGrab(handOf(), { part: 'decor', id: 'd-gone' }, [])).toBeNull();
    });
});

describe('a session', () => {
    it('regression: goes with what people put on its ground, in one step for Undo, and then has its handles', async () => {
        const all = managedSessions(), sessions = { ...all, list: all.list.filter(({ id }) => id === '1') }, from = areaOf(all, '1'), tool = buildTool('session');
        const hand = handOf({ tool, sessions, layout: { decor: { 'd-in': { kind: 'lamp', ...one }, 'd-out': { kind: 'lamp', x: two.x + 4, z: two.z } } } });
        const grab = held(sessionGrab(hand, '1')), dx = two.x - one.x, dz = two.z - one.z;
        expect(grab.at(dx, dz).reason).toBeNull();
        grab.drop(dx, dz);
        await answered();
        const to = all.setArea.mock.lastCall![1]!;
        if ('off' in to) throw new Error('it was taken off the ground');
        const [patch, along] = tool.change.mock.lastCall!;
        expect(along).toBe(true);
        expect(Object.keys(patch.decor!)).toEqual(['d-in']);
        expect(patch.decor!['d-in']!.x).toBeCloseTo(one.x + to.x - from.x, 5);
        expect(patch.decor!['d-in']!.z).toBeCloseTo(one.z + to.y - from.y, 5);
        expect(all.manage.desk.state.task).toEqual({ kind: 'resize', id: '1' });
    });

    it('regression: is refused where what stands on its ground cannot follow, and says what is in the way', async () => {
        const all = managedSessions(), sessions = { ...all, list: all.list.filter(({ id }) => id === '1') }, tool = buildTool('session');
        const grab = held(sessionGrab(handOf({ tool, sessions, layout: { decor: { 'd-in': { kind: 'lamp', ...one }, 'd-there': { kind: 'pine', ...two } } } }), '1'));
        expect(grab.at(two.x - one.x, two.z - one.z).reason).toBe(COPY.buildOverlapsDecor);
        grab.drop(two.x - one.x, two.z - one.z);
        await answered();
        expect(all.setArea).not.toHaveBeenCalled();
        expect(tool.change).not.toHaveBeenCalled();
    });

    it('regression: a move that was refused leaves the decorations where they are', async () => {
        const all = managedSessions(), sessions = { ...all, list: all.list.filter(({ id }) => id === '1') }, tool = buildTool('session');
        all.setArea.mockResolvedValueOnce({ ok: false, reason: 'failed' });
        held(sessionGrab(handOf({ tool, sessions, layout: { decor: { 'd-in': { kind: 'lamp', ...one } } } }), '1')).drop(two.x - one.x, two.z - one.z);
        await answered();
        expect(tool.change).not.toHaveBeenCalled();
    });

    it('regression: a move the host did not make says why', async () => {
        const all = managedSessions(), sessions = { ...all, list: all.list.filter(({ id }) => id === '1') }, tool = buildTool('session');
        all.setArea.mockResolvedValueOnce({ ok: false, reason: 'failed' });
        held(sessionGrab(handOf({ tool, sessions }), '1')).drop(two.x - one.x, two.z - one.z);
        await answered();
        expect(tool.say).toHaveBeenCalledExactlyOnceWith(COPY.sessionFailed);
    });

    it('regression: none is taken hold of while the last move is being written', () => {
        const sessions = managedSessions(), hand = handOf({ sessions });
        void sessions.manage.desk.write(() => new Promise<void>(() => undefined));
        expect(sessionGrab(hand, '2')).toBeNull();
    });

    it('regression: one the person may not change is not taken hold of; a click on one of theirs gives it its handles', () => {
        expect(sessionGrab(handOf({ sessions: managedSessions({ 2: { canEdit: false } }) }), '2')).toBeNull();
        const sessions = managedSessions();
        held(sessionGrab(handOf({ sessions }), '2')).click?.();
        expect(sessions.manage.desk.state.task).toEqual({ kind: 'resize', id: '2' });
    });
});
