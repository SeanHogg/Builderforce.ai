import { describe, expect, it } from 'vitest';
import type { AgentWorldRow } from '../agentWorldTypes';
import type { WorldObjectEdge } from '../worldEditing';
import { groupSystems, systemsOf, wholeSystems } from './worldSystems';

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
