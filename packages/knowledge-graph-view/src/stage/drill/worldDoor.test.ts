// @vitest-environment jsdom
/** WP-I wiring: zooming close to a building enters it, zooming back out past the leave distance leaves it. */
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WORLD_DOOR_ZOOM } from '@builderforce/agent-world/placement';
import { bindRig, type RigController } from '@builderforce/stage3d/kit';
import { U } from '../../compute/tasks/placement/levelGeometry';
import type { DrillModel } from '../../surface/transit/useDrill';
import type { StageBus } from '../anchor/stageBus';
import type { Placement } from '../types';
import type { StageMap } from './useStageMap';
import { useSemanticZoom } from './useSemanticZoom';
import { leaveDepthOf, worldDoorScope, worldDoorStepOf } from './worldDoor';

const worldRig = (distance: number, tx = 0, tz = 0) => ({
    cameraModel: {}, orbiting: true, distance, currentOrbit: { tx, tz }, canChangeZoomLevel: true, focusPoint: null,
});
const city = { cacheKey: '1|world|', position: new Float32Array([2 * U, 0, 0]), scale: new Float32Array([U]) };
const inside = { ...city, cacheKey: '1|world|package:b1', worldFloors: { buildingId: 'b1', floors: [] } };

describe('worldDoorScope', () => {
    it('applies outside on the city, a system or an app, and inside a building on it or a floor', () => {
        const rig = worldRig(30 * U);
        expect(worldDoorScope(city, rig, undefined)).toEqual({ inside: null, atBuilding: false });
        expect(worldDoorScope(city, rig, 'system')).toEqual({ inside: null, atBuilding: false });
        expect(worldDoorScope(inside, rig, 'package')).toEqual({ inside: 'b1', atBuilding: true });
        expect(worldDoorScope(inside, rig, 'layer')).toEqual({ inside: 'b1', atBuilding: false });
    });

    it('does not apply without the world model, on a code level or under another camera', () => {
        expect(worldDoorScope(city, { cameraModel: null, orbiting: true }, undefined)).toBeUndefined();
        expect(worldDoorScope(city, null, undefined)).toBeUndefined();
        expect(worldDoorScope(city, worldRig(1), 'class')).toBeUndefined();
        expect(worldDoorScope({ ...city, cacheKey: '1|3d|' }, worldRig(1), undefined)).toBeUndefined();
    });
});

describe('worldDoorStepOf', () => {
    const buildings = [{ id: 'b1', key: 'st:b1' }];
    const slotOf = (key: string) => (key === 'st:b1' ? 0 : -1);
    it('enters the building near the target when the camera is close, in stage units', () => {
        expect(worldDoorStepOf(city, worldRig((WORLD_DOOR_ZOOM.enter - 1) * U), null, buildings, slotOf)).toEqual({ enter: 'b1' });
        expect(worldDoorStepOf(city, worldRig((WORLD_DOOR_ZOOM.enter + 1) * U), null, buildings, slotOf)).toBeNull();
        expect(worldDoorStepOf(city, worldRig(5 * U, 2 * U + (WORLD_DOOR_ZOOM.reach + 1) * U), null, buildings, slotOf)).toBeNull();
    });

    it('leaves once the camera is past the leave distance', () => {
        expect(worldDoorStepOf(city, worldRig((WORLD_DOOR_ZOOM.leave + 1) * U), 'b1', buildings, slotOf)).toEqual({ leave: true });
        expect(worldDoorStepOf(city, worldRig((WORLD_DOOR_ZOOM.leave - 1) * U), 'b1', buildings, slotOf)).toBeNull();
    });

    it('climbs to just above the building frame', () => {
        expect(leaveDepthOf([{ level: 'package' }, { level: 'layer' }])).toBe(0);
        expect(leaveDepthOf([{ level: 'system' }, { level: 'package' }])).toBe(1);
        expect(leaveDepthOf([])).toBe(0);
    });
});

describe('regression: the world zoom dispatches the door steps', () => {
    const projector = { width: 400, height: 300, pxPerWorld: 1, project: (_x: number, _y: number, _z: number, out: Float64Array) => { out[0] = 0; out[1] = 0; return true; } };
    const station = { id: 'b1', refs: [] };
    const mapOf = (drill: string | null) => ({ drill, symbols: [], stations: { stations: [station], byId: new Map([['b1', station]]) }, keyOfStation: () => 'st:b1' }) as unknown as StageMap;
    const busOf = (placement: object, rig: object) => {
        const bus = { placement, projector, tweening: false, slotOf: (k: string | null) => (k === 'st:b1' ? 0 : -1), onFrame: () => () => {}, onSettle: () => () => {} } as unknown as StageBus;
        bindRig(bus, rig as unknown as RigController);
        return bus;
    };

    it('zooming close to a building enters it through the drill', () => {
        const drill = { stack: [], reanchored: { seq: 0, moves: new Map() }, view: null, symbols: [], canEnter: () => ({ can: true, level: 'package' }), enter: vi.fn(), out: vi.fn(), climb: vi.fn() } as unknown as DrillModel;
        const bus = busOf(city, worldRig(10 * U, 2 * U, 0)), map = mapOf(null);
        renderHook(() => useSemanticZoom(bus, drill, map, true));
        expect(drill.enter).toHaveBeenCalledWith('b1');
        expect(drill.climb).not.toHaveBeenCalled();
    });

    it('zooming out past the leave distance inside a building leaves it (back to the city)', () => {
        const drill = { stack: [{ level: 'package', ref: 'b1' }], reanchored: { seq: 0, moves: new Map() }, view: null, symbols: [], canEnter: () => ({ can: false, reason: 'leaf' }), enter: vi.fn(), out: vi.fn(), climb: vi.fn() } as unknown as DrillModel;
        const bus = busOf(inside, worldRig(60 * U)), map = mapOf('package:b1');
        renderHook(() => useSemanticZoom(bus, drill, map, true));
        expect(drill.climb).toHaveBeenCalledWith(0);
        expect(drill.enter).not.toHaveBeenCalled();
        expect(drill.out).not.toHaveBeenCalled();
    });
});
