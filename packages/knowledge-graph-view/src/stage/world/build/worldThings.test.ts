import { describe, expect, it } from 'vitest';
import { fixedSites } from '@builderforce/creation-canvas-contract';
import type { AgentWorldRow } from '../../../viewSpec/agentWorldTypes';
import { decorationSolids } from './decorations';
import { hqAt } from './hqAt';
import { cityMoves, rowsAsLaid, thingOfRow } from './layoutRows';
import { RectIndex } from './rectIndex';
import { smallestAt, thingUnder, worldThings } from './worldThings';

const hq: AgentWorldRow = { id: 'agents', title: 'HQ', landmark: 'hq' };
const town: AgentWorldRow = { id: 'town:make', title: 'Make Town', landmark: 'town', town: { town: 'make', hue: 'areaMake', needs: 0 } };
const gate: AgentWorldRow = { id: 'gate', title: 'Gate', landmark: 'gate' };
const app: AgentWorldRow = { id: 'app', title: 'App', landmark: 'app' };
const model: AgentWorldRow = { id: 'm1', title: 'Chair', landmark: 'model' };
const mail: AgentWorldRow = { id: 'object:mail', title: 'Mail', landmark: 'app', object: { x: 1, z: 1, width: 2, depth: 2 } };
const places = [hq, town, gate, app, model, mail];

describe('the layout as the World reads it', () => {
    it('regression: gives each fixed thing its one id; an object is the board\'s', () => {
        expect(places.map(thingOfRow)).toEqual(['hq:main', 'town:make', 'landmark:gate', 'kiosk:app', 'landmark:model:m1', null]);
    });

    it('regression: says on the row where people put it, and hands back the same rows while nobody moved any', () => {
        expect(rowsAsLaid(places, undefined)).toBe(places);
        expect(rowsAsLaid(places, { things: {} })).toBe(places);
        expect(rowsAsLaid(places, { things: { 'kiosk:gone': { x: 1, z: 1, w: 1, d: 1 } } })).toBe(places);
        const laid = rowsAsLaid(places, { things: { 'hq:main': { x: 30, z: 4, w: 21, d: 21 } } });
        expect(laid[0]).toEqual({ ...hq, laid: { x: 30, z: 4 } });
        expect(laid[1]).toBe(town);
        expect([hqAt(laid), hqAt(places)]).toEqual([{ x: 30, z: 4 }, { x: 0, z: 0 }]);
    });

    it('regression: gives a repository the moves of its own city, and none when nothing of it moved', () => {
        const spot = { x: 5, z: 6, w: 1, d: 1 }, things = { 'district:one/src': spot, 'building:one/src/a.ts': spot, 'district:two/src': spot, 'town:make': spot };
        expect(cityMoves({ things }, 'one')).toEqual({ districts: [['src', [5, 6]]], buildings: [['src/a.ts', [5, 6]]] });
        expect(cityMoves({ things }, 'three')).toBeUndefined();
        expect(cityMoves({ things: { 'hq:main': spot } }, 'three')).toEqual({ hq: [5, 6], districts: [], buildings: [] });
    });
});

describe('the things a person can take hold of', () => {
    const city = [{ id: 'district:r/a', name: 'a', x: 50, z: 0, w: 10, d: 10 }, { id: 'building:r/a/x', name: 'x', x: 50, z: 0, w: 1, d: 1, key: 'mark-x', district: 'district:r/a' }];
    const things = worldThings(places, city), named = (id: string) => things.find((thing) => thing.id === id);

    it('regression: stand on the ground the rule keeps for them', () => {
        expect(things.map(({ id }) => id).sort()).toEqual(['building:r/a/x', 'district:r/a', 'hq:main', 'kiosk:app', 'landmark:gate', 'landmark:model:m1', 'town:make']);
        const { rect } = fixedSites().find(({ id }) => id === 'make')!;
        expect(named('town:make')?.rect).toEqual(rect);
        expect(named('hq:main')?.rect.w).toBe(fixedSites().find(({ id }) => id === 'hq')?.rect.w);
        expect(named('building:r/a/x')).toMatchObject({ mark: 'mark-x', district: 'district:r/a', rect: { x: 49.5, y: -0.5, w: 1, h: 1 } });
    });

    it('regression: the one whose walls are pressed is taken, else the smallest whose ground is', () => {
        expect(thingUnder(things, { source: 'place', ref: 'gate' }, { x: 50, z: 0 })?.id).toBe('landmark:gate');
        expect(thingUnder(things, { source: 'mark', ref: 'mark-x' }, { x: 0, z: 0 })?.id).toBe('building:r/a/x');
        expect(thingUnder(things, null, { x: 50, z: 0 })?.id).toBe('building:r/a/x');
        expect(thingUnder(things, null, { x: 53, z: 3 })?.id).toBe('district:r/a');
        expect(smallestAt(things, { x: 500, z: 500 })).toBeNull();
    });
});

it('finds what a rectangle overlaps across the cells of the index, and not what it only touches', () => {
    const index = new RectIndex([{ x: -20, y: -20, w: 30, h: 2 }, { x: 40, y: 40, w: 1, h: 1 }]);
    expect(index.overlaps({ x: 5, y: -19, w: 2, h: 20 })).toBe(true);
    expect(index.overlaps({ x: 10, y: -20, w: 2, h: 2 })).toBe(false);
    expect(index.overlaps({ x: 20, y: 20, w: 2, h: 2 })).toBe(false);
    expect(new RectIndex([]).overlaps({ x: 0, y: 0, w: 9, h: 9 })).toBe(false);
});

describe('what people put down', () => {
    it('regression: is the same in every browser: a pine gets its turn and colours from its id', () => {
        const pine = { kind: 'pine', x: 1, z: 2 } as const;
        expect(decorationSolids('d-1', pine)).toEqual(decorationSolids('d-1', pine));
    });

    it('regression: a path that is turned lies the other way, and is seen on a plaza, and both on grass', () => {
        const top = (kind: 'path' | 'plaza' | 'grass', turned?: true) => decorationSolids('d-1', { kind, x: 0, z: 0, ...(turned && { turned }) })[1]!;
        expect([top('path', true).w, top('path', true).d]).toEqual([top('path').d, top('path').w]);
        expect(top('path').y).toBeGreaterThan(top('plaza').y);
        expect(top('plaza').y).toBeGreaterThan(top('grass').y);
    });
});
