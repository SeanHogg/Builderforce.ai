import { describe, expect, it } from 'vitest';
import { gateAnchor } from '../world/landmarks/landmarkSites';
import { crewGate, spawnPoint } from './AgentFigures';

describe('a review crew walks in from the city gate', () => {
    it('regression: a crew figure first stands at the gate, even one a run delegated (it has an owner); off the world level it stands on its target', () => {
        const gate = { x: 4, y: 0, z: 21 };
        const walkers = new Map([['lead', { x: 1, y: 0, z: 1 }]]);
        expect(spawnPoint({ crew: true }, walkers, gate)).toEqual(gate);
        expect(spawnPoint({ crew: true, parentId: 'lead' }, walkers, gate)).toEqual(gate);
        expect(spawnPoint({ parentId: 'lead' }, walkers, gate)).toEqual({ x: 1, y: 0, z: 1 });
        expect(spawnPoint({}, walkers, gate)).toBeUndefined();
        expect(spawnPoint({ crew: true }, walkers, null)).toBeUndefined();
        expect(spawnPoint({ crew: true, parentId: 'lead' }, walkers, null)).toEqual({ x: 1, y: 0, z: 1 });
    });

    it('regression: the crew gate is the CityGate anchor at the world level, and none elsewhere', () => {
        const [x, y, z] = gateAnchor([]).position;
        expect(crewGate(true, [])).toEqual({ x, y, z });
        expect(crewGate(false, [])).toBeNull();
        const anchored = crewGate(true, [{ id: 'site:gate', kind: 'gate', position: [7, 0, 9], label: [7, 2, 9] } as never]);
        expect(anchored).toEqual({ x: 7, y: 0, z: 9 });
    });
});
