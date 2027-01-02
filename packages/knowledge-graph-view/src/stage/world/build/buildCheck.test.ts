import { describe, expect, it } from 'vitest';
import { areaOf } from '../../../viewSpec/sessions/managedSessions.test-util';
import { boatReason, clearedReason, decorReason, isFixedPiece, layoutGroundOf, layoutReason, layoutRefusalText, needOf, objectsJudge, pieceKind, pieceRect } from './buildCheck';
import { COPY, GROUND, handOf, object } from './buildHand.test-util';

const { one, two } = GROUND;
const spot = (at: { x: number; z: number }, side = 2) => ({ ...at, width: side, depth: side });

describe('why a step of the layout is refused', () => {
    it.each([
        ['town:make', 'Overlaps a town'], ['make', 'Overlaps a town'], ['hq', 'Overlaps HQ'], ['hq-behind', 'Overlaps HQ'], ['kiosk:app', 'Overlaps the kiosks'],
        ['landmark:gate', 'Overlaps the yard'], ['district:r/a', 'Overlaps the code city'], ['object:object:mail', 'Overlaps another object'], ['d-1', 'Overlaps a decoration'],
    ])('regression: names what is in the way: %s', (by, words) => {
        expect(layoutRefusalText({ reason: 'taken', id: 'x', by }, COPY)).toBe(words);
    });

    it('regression: names a session the person is in, and says so of one they are not in', () => {
        expect(layoutRefusalText({ reason: 'taken', id: 'x', by: 'session' }, COPY, 'Plan')).toBe('Overlaps Plan');
        expect(layoutRefusalText({ reason: 'taken', id: 'x', by: 'session' }, COPY)).toBe('Overlaps a session you are not in');
    });

    it('says when there is water, and when the World is full', () => {
        expect(layoutRefusalText({ reason: 'water', id: 'x' }, COPY)).toBe(COPY.groundWater);
        expect(layoutRefusalText({ reason: 'full', part: 'decor' }, COPY)).toBe(COPY.buildFull);
    });

    it('regression: a fixed thing does not go on a session, an object, a decoration or water', () => {
        const kiosk = (at: { x: number; z: number }) => ({ things: { 'kiosk:app': { ...at, w: 2, d: 2 } } });
        const inSession = handOf();
        expect(layoutReason(inSession, layoutGroundOf(inSession), kiosk(two))).toBe('Overlaps Launch');
        const open = handOf({ sessions: undefined, places: [object('object:mail', 'Mail', two.x, two.z)] });
        expect(layoutReason(open, layoutGroundOf(open), kiosk(two))).toBe(COPY.buildOverlapsObject);
        const planted = handOf({ sessions: undefined, layout: { decor: { 'd-1': { kind: 'pine', ...two } } } });
        expect(layoutReason(planted, layoutGroundOf(planted), kiosk(two))).toBe(COPY.buildOverlapsDecor);
        expect(layoutReason(open, layoutGroundOf(open), kiosk({ x: 3, z: 68 }))).toBe(COPY.groundWater);
    });
});

describe('the objects in hand', () => {
    const places = [object('object:a', 'A', one.x, one.z), object('object:b', 'B', one.x + 4, one.z), object('object:f', 'Fence', one.x - 4, one.z, {}, { landmark: 'frame' })];
    const judge = objectsJudge(handOf({ places }), new Set(['object:a']));

    it('regression: go on free ground and into a fenced area, and not on another object', () => {
        expect(judge([spot({ x: one.x, z: one.z + 1 })])).toBeNull();
        expect(judge([spot({ x: one.x - 4, z: one.z })])).toBeNull();
        expect(judge([spot({ x: one.x + 3, z: one.z })])).toBe('Overlaps another object');
    });

    it('regression: one of them that may not stand stops them all; what moves together is not in its own way', () => {
        expect(judge([spot(one), spot(two)])).toBe('Overlaps Launch');
        expect(judge([spot(one), spot({ x: 0, z: 0 })])).toBe('Overlaps HQ');
        expect(judge([spot({ x: 3, z: 400 })])).toBe(COPY.groundEdge);
        expect(objectsJudge(handOf({ places }), new Set(['object:a', 'object:b']))([spot({ x: one.x + 3, z: one.z })])).toBeNull();
    });
});

it('knows a piece by its id: a boat lies on water, the pier at the beach, the others on land', () => {
    expect(pieceKind('boat:2')).toBe('boat');
    expect(['boat:0', 'pier:0', 'pine:12', 'rocks:1'].map(needOf)).toEqual(['water', 'beach', 'land', 'land']);
    expect(pieceRect({ solids: [{ x: 1, z: 2 }, { x: 3, z: 2 }] as unknown as Parameters<typeof pieceRect>[0]['solids'] })).toMatchObject({ x: 0.4, y: 1.4, h: expect.closeTo(1.2) });
});

it('regression: only the pier is fixed', () => {
    expect(['boat:0', 'pier:0', 'pine:12', 'rocks:1'].filter(isFixedPiece)).toEqual(['pier:0']);
});

it('regression: says when somebody changed a thing since', () => {
    expect(layoutRefusalText({ reason: 'changed', id: 'd-1' }, COPY)).toBe(COPY.buildChanged);
});

it('regression: decorations are judged by what stands there and by the water, and by no session', () => {
    const { layout } = handOf({ layout: { decor: { 'd-1': { kind: 'pine', ...two } } } });
    const lamp = (at: { x: number; z: number }) => decorReason(layout, { 'd-2': { kind: 'lamp', ...at } }, COPY);
    expect(lamp(one)).toBeNull();
    expect(lamp(two)).toBe(COPY.buildOverlapsDecor);
    expect(lamp({ x: 3, z: 68 })).toBe(COPY.groundWater);
});

it('regression: a boat lies with all of it on the water', () => {
    expect(boatReason({ x: 2, y: 67, w: 2, h: 2 }, COPY)).toBeNull();
    expect(boatReason({ x: 2, y: 50, w: 2, h: 18 }, COPY)).toBe('A boat stays on the water');
});

it('says whose ground it is that the scenery leaves free, and that it is somebody else\'s when nobody here knows it', () => {
    const hand = handOf();
    expect(clearedReason(areaOf(hand.sessions!, '1'), hand)).toBe('Overlaps Plan');
    expect(clearedReason({ x: 900, y: 900, w: 1, h: 1 }, hand)).toBe('Overlaps a session you are not in');
});
