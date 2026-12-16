import { describe, expect, it, vi } from 'vitest';
import { AGENT_WORLD_COPY_EN } from '../../viewSpec/agentWorldCopy';
import type { StageBus } from '../anchor/stageBus';
import { ACTION_IDS, AFFORD, barActions, routeOf, verbLabel } from './affordances';
import { enterFloor } from './markPort';
import { target } from './targetFixture';
import { floorTargets } from './targets';

const floors = {
    buildingId: 'b1',
    floors: [
        { layerId: 'L2', label: 'Services', number: 2, selected: false, files: ['f:a', 'f:b'] },
        { layerId: 'L1', label: 'Core', number: 1, selected: true, files: ['f:c'] },
        { layerId: 'L0', label: 'Empty', number: 0, selected: false, files: [] },
    ],
};
const level = { level: 'package', ref: 'b1', name: 'B', children: [], total: 0, notOnMap: { stations: 0, files: 0, examples: [] } } as never;
const slots: Record<string, number> = { 'f:a': 0, 'f:b': 1, 'f:c': 2 };
const rooms = [
    target('room', { key: 'f:a', ref: 'f:a', source: 'mark', slot: 0, min: [0, 4, 0], max: [2, 6, 2] }),
    target('room', { key: 'f:b', ref: 'f:b', source: 'mark', slot: 1, min: [3, 4, -1], max: [5, 7, 1] }),
    target('room', { key: 'f:c', ref: 'f:c', source: 'mark', slot: 2, min: [0, 0, 0], max: [2, 3, 2] }),
];

describe('the elevator stops inside a building', () => {
    it('regression: each floor you are not on is an elevator stop boxed round its rooms; none outside a building', () => {
        const stops = floorTargets({ worldFloors: floors, level }, rooms, (key) => slots[key] ?? -1);
        expect(stops.map((t) => [t.key, t.kind, t.source, t.ref, t.name])).toEqual([['floor:L2', 'elevator', 'floor', 'L2', 'Services']]);
        expect(stops[0]!.min).toEqual([0, 4, -1]);
        expect(stops[0]!.max).toEqual([5, 7, 2]);
        expect(floorTargets({ worldFloors: floors, level: { ...(level as object), level: 'world' } as never }, rooms, (key) => slots[key] ?? -1)).toEqual([]);
        expect(floorTargets({ level }, rooms, (key) => slots[key] ?? -1)).toEqual([]);
    });

    it('regression: an elevator stop\'s badge and Enter take the elevator to its floor; without the drill it shows no chip', () => {
        const enter = vi.fn();
        const stop = target('elevator', { key: 'floor:L2', ref: 'L2', source: 'floor' });
        expect(AFFORD.elevator.verb).toBe('enter');
        expect(barActions(stop, { enterFloor: enter })).toEqual(['enter']);
        expect(verbLabel(stop, { enterFloor: enter }, AGENT_WORLD_COPY_EN)).toBe(AGENT_WORLD_COPY_EN.actEnter);
        routeOf('enter', stop, { enterFloor: enter })!();
        expect(enter).toHaveBeenCalledWith('L2');
        expect(barActions(stop, {})).toEqual([]);
    });

    it('regression: enterFloor drives the stage drill\'s selectFloor with the building and the floor\'s name', () => {
        const selectFloor = vi.fn();
        const bus = { placement: { worldFloors: floors }, selectFloor } as unknown as StageBus;
        expect(enterFloor(bus, 'L2')).toBe(true);
        expect(selectFloor).toHaveBeenCalledWith('b1', 'L2', 'Services');
        expect(enterFloor(bus, 'nope')).toBe(false);
        expect(enterFloor({ ...bus, selectFloor: null } as unknown as StageBus, 'L2')).toBe(false);
    });

    it('regression: no agent offers Pause (no host can pause a run, AE-G103), so the action does not exist', () => {
        expect(ACTION_IDS).not.toContain('pause');
        expect(AFFORD.agent.bar).toEqual(['chat', 'follow']);
    });
});
