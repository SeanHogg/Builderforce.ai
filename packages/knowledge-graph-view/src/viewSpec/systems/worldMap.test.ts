import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../agentWorldTypes';
import type { WorldSessions } from '../sessions/worldSessions';
import { townRows, wholeGround } from '../worldTowns';
import { mapBoxOf, placeNames, worldMapOf } from './worldMap';

const sessions = {
    entered: 's1',
    list: [
        { id: 's1', title: 'Shop', stand: { on: 'ground', auto: false, area: { x: 40, y: 20, w: 14, h: 10, hue: 200 } } },
        { id: 's2', title: 'Put away', stand: { on: 'off' } },
    ],
    taken: [{ x: -80, y: -40, w: 20, h: 10 }],
} as unknown as WorldSessions;
const places = [
    ...townRows([{ id: 'run', name: 'Run', hue: 'areaRun', places: [] }] as unknown as Parameters<typeof townRows>[0]),
    { id: 'object:a', title: 'Brief', object: { x: 45, z: 24, width: 3, depth: 2 } },
    { id: 'hq', title: 'HQ', landmark: 'hq' },
] as AgentWorldRow[];

describe('worldMapOf', () => {
    const map = worldMapOf(places, sessions);

    it('has the sessions that stand on the ground, by the middle of their area, and says which one the person is in', () => {
        expect(map.sessions).toEqual([{ id: 's1', name: 'Shop', hue: 200, here: true, ground: { x: 47, z: 25, width: 14, depth: 10 } }]);
    });

    it('has the towns and the objects, and ground of others without a name', () => {
        expect(map.towns.map(({ name, town }) => [name, town])).toEqual([['Run', 'run']]);
        expect(map.objects.map(({ id }) => id)).toEqual(['object:a']);
        expect(map.taken).toEqual([{ x: -70, z: -35, width: 20, depth: 10 }]);
    });

    it('holds everything inside its edges', () => {
        for (const ground of [...map.taken, ...[...map.sessions, ...map.towns, ...map.objects].map((mark) => mark.ground)]) {
            const { left, top, width, height } = mapBoxOf(ground, map.ground);
            expect(Math.min(left, top)).toBeGreaterThan(0);
            expect(Math.max(left + width, top + height)).toBeLessThan(100);
        }
    });

    it('is the yard of the HQ alone while nothing else stands', () => {
        const empty = worldMapOf([], undefined);
        expect([empty.ground.x, empty.ground.z]).toEqual([0, 0]);
        expect([empty.sessions, empty.taken, empty.towns, empty.objects]).toEqual([[], [], [], []]);
    });

    it('regression: a town and the HQ are where they were moved to, and the map holds both there', () => {
        const town = { x: 300, z: -200 }, hq = { x: -250, z: 150 };
        const moved = places.map((row) => (row.town ? { ...row, laid: town } : row.landmark === 'hq' ? { ...row, laid: hq } : row));
        const after = worldMapOf(moved, undefined), whole = wholeGround(moved)!;
        expect(after.towns[0]!.ground).toMatchObject(town);
        for (const ground of [after.towns[0]!.ground, { ...hq, width: 30, depth: 30 }]) {
            const { left, top, width, height } = mapBoxOf(ground, after.ground);
            expect(Math.min(left, top)).toBeGreaterThan(0);
            expect(Math.max(left + width, top + height)).toBeLessThan(100);
        }
        // The same stretch the whole World is shown over, with the map's air round it.
        expect([after.ground.x, after.ground.z]).toEqual([whole.x, whole.z]);
        expect(after.ground.width / whole.width).toBeCloseTo(after.ground.depth / whole.depth);
    });
});

describe('regression: placeNames, names that would lie over each other', () => {
    const ground = { x: 0, z: 0, width: 280, depth: 280 };
    const at = (x: number, z: number) => ({ x, z, width: 10, depth: 10 });
    const session = (id: string, x: number, z: number, here = false, name = id) => ({ id, name, hue: 1, here, ground: at(x, z) });
    const town = (id: string, x: number, z: number) => ({ id, name: id, town: 'run' as const, ground: at(x, z) });
    const names = (sessions: ReturnType<typeof session>[], towns: ReturnType<typeof town>[] = []) => [...placeNames({ ground, sessions, towns }).written].sort();

    it('the session the person is in keeps its name, then the towns, then the sessions in their order', () => {
        expect(names([session('a', 0, 0), session('b', 4, 4), session('c', 8, 8, true)], [town('t', 6, 0)])).toEqual(['c', 't']);
        expect(names([session('a', 0, 0), session('b', 4, 4)], [town('t', 6, 0)])).toEqual(['t']);
        expect(names([session('a', 0, 0), session('b', 4, 4)])).toEqual(['a']);
    });

    it('regression: every town has its name, and one that would lie over another stands above or under its place', () => {
        const towns = [town('make', 0, 0), town('run', 6, 2)];
        const { written, shifts } = placeNames({ ground, sessions: [], towns });
        expect([...written].sort()).toEqual(['make', 'run']);
        expect(shifts.has('make')).toBe(false);
        expect(shifts.get('run')).not.toBe(0);
        expect(shifts.has('run')).toBe(true);
    });

    it('a name with room is written, above, below or beside', () => {
        expect(names([session('a', 0, 0), session('b', 0, 30), session('c', 60, 0), session('d', 0, -30)])).toEqual(['a', 'b', 'c', 'd']);
        // A long one reaches further, and so does a wide script.
        expect(names([session('a', 0, 0), session('b', 60, 0, false, 'A session with a long name')])).toEqual(['a']);
        expect(names([session('a', 0, 0, false, '会话名称'), session('b', 50, 0, false, '会话名称')])).toEqual(['a']);
    });

    it('no two written names overlap among hundreds, and the same map gives the same names', () => {
        const many = Array.from({ length: 600 }, (_, i) => session(`s${i}`, ((i * 37) % 260) - 130, ((i * 91) % 260) - 130));
        const shown = names(many), stands = many.filter(({ id }) => shown.includes(id));
        expect(shown.length).toBeGreaterThan(5);
        for (const one of stands) for (const other of stands) {
            if (one !== other) expect(Math.abs(one.ground.x - other.ground.x) >= 34 || Math.abs(one.ground.z - other.ground.z) >= 24).toBe(true);
        }
        expect(names(many)).toEqual(shown);
    });
});

describe('mapBoxOf', () => {
    it('gives shares of the map, from its far left corner', () => {
        expect(mapBoxOf({ x: 0, z: 0, width: 10, depth: 10 }, { x: 0, z: 0, width: 100, depth: 50 })).toEqual({ left: 45, top: 40, width: 10, height: 20 });
    });
});
