/** regression: each mode of Build takes hold of its own kind, and "Move here" offers and carries what this person may move. */
import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { sceneryPlan } from '../terrain/sceneryPlan';
import { carriedGrab, pressed, type Press } from './buildPress';
import { COPY, GROUND, buildTool, editingOf, handOf, object } from './buildHand.test-util';
import { movablesOf, systemTitle } from './movables';

const { one, two } = GROUND;
const EDGE = { id: 'e', from: 'object:a', to: 'object:b', label: '' };
const gate: AgentWorldRow = { id: 'gate', title: 'Gate', landmark: 'gate' };
const places = [object('object:a', 'Mail', one.x - 3, one.z), object('object:b', 'Table', one.x + 3, one.z), object('object:c', 'Note', one.x, one.z + 3), gate];
const press = (at: { x: number; z: number }, on: Press['on'] = null, shift = false): Press => ({ at, on, shift });
const onA = press({ x: one.x - 3, z: one.z });

const liftedBy = (...asked: Parameters<typeof pressed>) => { const grab = pressed(...asked); return grab && grab !== 'locked' ? [...grab.lifted] : grab; };

describe('a press on the ground', () => {
    it('regression: takes the object, and with it the others that are selected; a click selects it, with Shift adds it', () => {
        const editing = editingOf([EDGE], { selected: ['object:a', 'object:c'] }), hand = handOf({ places, editing });
        expect(liftedBy(hand, onA, [])).toEqual(['object:a', 'object:c']);
        expect(liftedBy(hand, press({ x: one.x + 3, z: one.z }), [])).toEqual(['object:b']);
        for (const [shift, how] of [[false, 'only'], [true, 'toggle']] as const) {
            const grab = pressed(hand, { ...onA, shift }, []);
            if (grab && grab !== 'locked') grab.click?.();
            expect(editing.select).toHaveBeenLastCalledWith(['object:a'], how);
        }
    });

    it('regression: takes the fixed thing whose walls are pressed, not the object on the ground behind it', () => {
        const onGate = press(onA.at, { source: 'place', ref: 'gate', key: 'gate' }), other = press(onA.at, { source: 'agent', ref: 'ada', key: 'agent:ada' });
        expect(liftedBy(handOf({ places }), onGate, [])).toEqual(['gate']);
        expect(liftedBy(handOf({ places, tool: buildTool('system') }), onGate, [])).toBeNull();
        expect(liftedBy(handOf({ places }), other, [])).toEqual(['object:a']);
    });

    it('regression: in System takes all that is connected to it, and nothing where no object is', () => {
        const hand = handOf({ places, editing: editingOf([EDGE]), tool: buildTool('system') });
        expect(liftedBy(hand, onA, [])).toEqual(['object:a', 'object:b']);
        expect(liftedBy(hand, press(two), [])).toBeNull();
    });

    it('regression: in Session takes the session, and nothing between them', () => {
        const hand = handOf({ places, tool: buildTool('session') });
        expect(pressed(hand, press(two), [])).toMatchObject({ middle: two });
        expect(pressed(hand, press({ x: 0, z: 0 }), [])).toBeNull();
    });

    it('regression: what everybody shares is taken only by who may change it', () => {
        const pine = sceneryPlan().pines[0]!, onGate = press({ x: 4, z: 21 }, { source: 'place', ref: 'gate', key: 'landmark:gate' });
        expect(liftedBy(handOf({ places }), onGate, [])).toEqual(['gate']);
        expect(liftedBy(handOf({ places, canLayout: false }), onGate, [])).toBeNull();
        expect(pressed(handOf({ tool: buildTool('landscape') }), press(pine), [pine])).not.toBeNull();
        expect(pressed(handOf({ tool: buildTool('landscape'), canLayout: false }), press(pine), [pine])).toBeNull();
    });
});

describe('Move here', () => {
    const city = [{ id: 'district:r/a', name: 'src', ...two, w: 6, d: 6 }, { id: 'building:r/a/x', name: 'x.ts', ...two, w: 1, d: 1, key: 'x', district: 'district:r/a' }];
    const pieces = sceneryPlan().beach.filter(({ id }) => id === 'boat:2');
    const decor = { 'd-1': { kind: 'path', ...two } } as const;

    it('regression: lists the landmarks, the landscape, the Systems and the objects, and no building of the city', () => {
        const hand = handOf({ places, city, editing: editingOf([EDGE]), layout: { decor } });
        expect(movablesOf(hand, pieces).map(({ group, name }) => `${group} ${name}`)).toEqual([
            'landmark Gate', 'landmark src', 'landscape path', 'landscape boat', 'system Mail system', 'object Mail', 'object Table', 'object Note',
        ]);
    });

    it('regression: does not list the pier, which stays where it was built', () => {
        const keys = movablesOf(handOf(), sceneryPlan().beach).map(({ key }) => key);
        expect(keys).toContain('scenery:boat:2');
        expect(keys).not.toContain('scenery:pier:0');
    });

    it('regression: lists only what this person may move', () => {
        const groups = (given: Parameters<typeof handOf>[0]) => new Set(movablesOf(handOf({ places, layout: { decor }, ...given }), pieces).map(({ group }) => group));
        expect(groups({ canLayout: false })).toEqual(new Set(['object']));
        expect(groups({ editing: undefined })).toEqual(new Set(['landmark', 'landscape']));
        expect(groups({ canLayout: false, editing: editingOf([], { editable: false }) })).toEqual(new Set());
    });

    it('regression: takes in hand everything it lists, with its name', () => {
        const hand = handOf({ places, city, editing: editingOf([EDGE]), layout: { decor } });
        const names = movablesOf(hand, pieces).map(({ carry }) => carriedGrab(hand, carry, pieces)?.name);
        expect(names).toEqual(['Gate', 'src', COPY.buildDecoration, COPY.buildDecoration, 'Mail system', 'Mail', 'Table', 'Note']);
    });

    it('has nothing in hand once the thing is gone, or once the person may not move it', () => {
        expect(carriedGrab(handOf({ places }), { kind: 'row', id: 'object:gone' }, [])).toBeNull();
        expect(carriedGrab(handOf({ places, canLayout: false }), { kind: 'row', id: 'gate' }, [])).toBeNull();
        expect(carriedGrab(handOf({ layout: { decor }, canLayout: false }), { kind: 'piece', piece: { part: 'decor', id: 'd-1' } }, [])).toBeNull();
    });

    it('calls a System by the name people gave it', () => {
        const { objects } = handOf({ places: [object('object:a', 'Mail', 0, 0), object('object:b', 'Table', 4, 0, { systemName: 'Support' })] });
        expect(systemTitle(['object:a', 'object:b'], objects, COPY)).toBe('Support');
    });
});
