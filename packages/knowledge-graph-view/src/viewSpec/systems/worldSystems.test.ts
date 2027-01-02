import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../agentWorldTypes';
import type { WorldObjectEdge } from '../worldEditing';
import { groupSystems, systemNameOf, systemsOf, wholeSystems } from './worldSystems';

const edge = (from: string, to: string): WorldObjectEdge => ({ id: `${from}-${to}`, from, to, label: '' });

describe('groupSystems', () => {
    it('joins every object that can be reached, whichever way a connection points', () => {
        const { systems, independent, of } = groupSystems(['a', 'b', 'c', 'd', 'e', 'f'], [edge('c', 'a'), edge('c', 'd'), edge('f', 'e')]);
        expect(systems).toEqual([{ id: 'a', ids: ['a', 'c', 'd'] }, { id: 'e', ids: ['e', 'f'] }]);
        expect(independent).toEqual(['b']);
        expect(of.get('d')?.id).toBe('a');
        expect(of.get('b')).toBeUndefined();
    });

    it('takes a ring, a repeated connection and one from an object to itself', () => {
        const { systems, independent } = groupSystems(['a', 'b', 'c', 'd'], [edge('a', 'b'), edge('b', 'c'), edge('c', 'a'), edge('a', 'b'), edge('d', 'd')]);
        expect(systems.map(({ ids }) => ids)).toEqual([['a', 'b', 'c']]);
        expect(independent).toEqual(['d']);
    });

    it('lets a connection to something that is not on the ground join nothing', () => {
        expect(groupSystems(['a', 'b'], [edge('a', 'gone'), edge('gone', 'b')]).independent).toEqual(['a', 'b']);
    });

    it('takes a long chain and a full board in one pass', () => {
        const ids = Array.from({ length: 20_000 }, (_, i) => `o${i}`);
        const { systems } = groupSystems(ids, ids.slice(1).map((id, i) => edge(ids[i]!, id)));
        expect(systems).toHaveLength(1);
        expect(systems[0]!.ids).toHaveLength(20_000);
    });
});

describe('regression: systemNameOf, the name people gave a System', () => {
    const rows = (names: Record<string, string | undefined>) => new Map(Object.entries(names).map(([id, systemName]) =>
        [id, { id, title: id, object: { x: 0, z: 0, width: 1, depth: 1, ...(systemName && { systemName }) } } as AgentWorldRow]));

    it('without one there is no name, and a new one is stored on the object with the lowest id', () => {
        expect(systemNameOf(['c', 'a', 'b'], rows({ a: undefined, b: undefined, c: undefined }))).toEqual({ carrier: 'a' });
    });

    it('goes where the object that carries it goes: it stays when the System gains or loses others', () => {
        const objects = rows({ a: undefined, b: 'Orders', c: undefined });
        expect(systemNameOf(['b', 'c'], objects)).toEqual({ carrier: 'b', given: 'Orders' });
        expect(systemNameOf(['a', 'b', 'c'], objects)).toEqual({ carrier: 'b', given: 'Orders' });
    });

    it('merged, it is the name on the object with the lowest id, in whatever order the objects stand', () => {
        const objects = rows({ a: undefined, b: 'Orders', c: 'Billing', d: undefined });
        for (const ids of [['a', 'b', 'c', 'd'], ['d', 'c', 'b', 'a']]) expect(systemNameOf(ids, objects)).toEqual({ carrier: 'b', given: 'Orders' });
    });

    it('split, each part has its own name back, and a part without one has none', () => {
        const objects = rows({ a: undefined, b: 'Orders', c: 'Billing', d: undefined });
        expect(systemNameOf(['c', 'd'], objects).given).toBe('Billing');
        expect(systemNameOf(['a', 'd'], objects).given).toBeUndefined();
    });
});

describe('systemsOf', () => {
    const places = [
        { id: 'a', title: 'A', object: { x: 0, z: 0, width: 1, depth: 1 } }, { id: 'board', title: 'Board' },
        { id: 'b', title: 'B', object: { x: 4, z: 0, width: 1, depth: 1 } },
    ] as AgentWorldRow[];

    it('reads the placed objects only, and gives every reader the same answer until something changes', () => {
        const edges = [edge('a', 'b')], first = systemsOf(places, edges);
        expect(first.systems).toEqual([{ id: 'a', ids: ['a', 'b'] }]);
        expect(systemsOf(places, edges)).toBe(first);
        expect(systemsOf(places, []).independent).toEqual(['a', 'b']);
    });

    it('gives the whole System of each object, once', () => {
        const systems = systemsOf(places, [edge('a', 'b')]);
        expect(wholeSystems(['b', 'a', 'x'], systems)).toEqual(['a', 'b', 'x']);
    });
});
