// @vitest-environment jsdom
/** WP-I wiring: the world camera model on the stage's rig, and the world rail's − / + and track. */
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { WORLD_CAMERA_MOTION, worldCameraModel, worldTrackDistance, worldZoomKnob } from '@builderforce/agent-world/placement';
import type { RigController } from '@builderforce/stage3d/kit';
import { ZOOM_STEP } from '@builderforce/stage3d/stage';
import { U } from '../../compute/tasks/placement/levelGeometry';
import { WorldGraphContext, type RigChrome, type WorldGraph } from '../../viewSpec/worldGraph';
import type { StageBus } from '../anchor/stageBus';
import type { Placement } from '../types';
import { stageWorldCameraModel, useWorldRig, worldCameraOf, worldRigChrome } from './useWorldRig';

const placementOf = (camera: string, level: string, inside = false): Placement => ({
    cacheKey: `1|${camera}|`, level: { level }, ...(inside ? { worldFloors: { buildingId: 'b1', floors: [] } } : {}),
}) as unknown as Placement;
const city = placementOf('world', 'world');
const building = placementOf('world', 'package', true);

function rigOf(distance = 40 * U) {
    return {
        distance, motionMs: 300, yaw: 0, flat: false, depth: 1,
        setCameraModel: vi.fn(), dollyTo: vi.fn(), zoomBy: vi.fn(), orbitBy: vi.fn(),
    };
}
const asRig = (rig: ReturnType<typeof rigOf>) => rig as unknown as RigController;
const bus = { onSettle: () => () => {} } as unknown as StageBus;
const panZoom = { reset: vi.fn() };

describe('worldCameraOf', () => {
    it('is the city outside a building, the interior inside one, and nothing on a code level or another camera', () => {
        expect(worldCameraOf(city)).toEqual({ interior: false });
        expect(worldCameraOf(placementOf('world', 'system'))).toEqual({ interior: false });
        expect(worldCameraOf(building)).toEqual({ interior: true });
        expect(worldCameraOf(placementOf('world', 'class'))).toBeNull();
        expect(worldCameraOf(placementOf('3d', 'world'))).toBeNull();
    });
});

describe('regression: the stage adopts the world camera model', () => {
    it('sets the city model on a world placement, the interior one inside a building, and clears it elsewhere', () => {
        const rig = rigOf();
        const { rerender } = renderHook(({ placement }: { placement: Placement | null }) => useWorldRig({ rig: asRig(rig), placement, panZoom, settle: () => {}, bus }), { initialProps: { placement: city as Placement | null } });
        const last = () => rig.setCameraModel.mock.calls.at(-1)![0];
        expect(last().distance).toEqual(worldCameraModel(U, false).distance);
        expect(last().pitch).toEqual(worldCameraModel(U, false).pitch);
        rerender({ placement: building });
        expect(last().pitch).toEqual(worldCameraModel(U, true).pitch);
        const calls = rig.setCameraModel.mock.calls.length;
        rerender({ placement: null });
        expect(rig.setCameraModel.mock.calls.length).toBe(calls);
        rerender({ placement: placementOf('3d', 'world') });
        expect(last()).toBeNull();
    });

    it('publishes the rail chrome with the world knob and track, and takes it back on unmount', () => {
        const rig = rigOf(40 * U);
        const publishRig = vi.fn<(data: RigChrome | null) => void>();
        const wrapper = ({ children }: { children: ReactNode }) => <WorldGraphContext.Provider value={{ publishRig } as unknown as WorldGraph}>{children}</WorldGraphContext.Provider>;
        const { unmount } = renderHook(() => useWorldRig({ rig: asRig(rig), placement: city, panZoom, settle: () => {}, bus }), { wrapper });
        const chrome = publishRig.mock.calls.at(-1)![0]!;
        expect(chrome.zoom).toBeCloseTo(worldZoomKnob(40));
        expect(typeof chrome.track).toBe('function');
        unmount();
        expect(publishRig).toHaveBeenLastCalledWith(null);
    });

    it('regression: heights sink as the view goes flat only inside the world shell; a plain Map keeps the extrude at full', () => {
        const plain = rigOf();
        renderHook(() => useWorldRig({ rig: asRig(plain), placement: city, panZoom, settle: () => {}, bus }));
        const plainModel = plain.setCameraModel.mock.calls.at(-1)![0];
        expect(plainModel.distance).toEqual(worldCameraModel(U, false).distance);
        expect(plainModel.extrudeAt(85)).toBe(1);

        const inShell = rigOf();
        const wrapper = ({ children }: { children: ReactNode }) => <WorldGraphContext.Provider value={{ publishRig: vi.fn() } as unknown as WorldGraph}>{children}</WorldGraphContext.Provider>;
        renderHook(() => useWorldRig({ rig: asRig(inShell), placement: city, panZoom, settle: () => {}, bus }), { wrapper });
        const shellModel = inShell.setCameraModel.mock.calls.at(-1)![0];
        expect(shellModel.extrudeAt(85)).toBeCloseTo(worldCameraModel(U, false).extrudeAt(85));
        expect(shellModel.extrudeAt(85)).toBeLessThan(0.5);
    });
});

describe('stageWorldCameraModel', () => {
    it('is the world model with or without its height sink', () => {
        const full = stageWorldCameraModel(false, false);
        expect(full.extrudeAt(85)).toBe(1);
        expect(full.pitch).toEqual(worldCameraModel(U, false).pitch);
        expect(stageWorldCameraModel(true, true).extrudeAt(60)).toBe(worldCameraModel(U, true).extrudeAt(60));
    });
});

describe('regression: the world rail drives the rig by the mockup\'s numbers', () => {
    it('− and + dolly by ×1.38 and ×0.72 under the world model', () => {
        const rig = rigOf(50 * U);
        const settle = vi.fn();
        const chrome = worldRigChrome(asRig(rig), true, panZoom, settle);
        chrome.nav('in');
        expect(rig.dollyTo.mock.calls[0]![0]).toBeCloseTo(50 * U * WORLD_CAMERA_MOTION.zoomIn);
        chrome.nav('out');
        expect(rig.dollyTo.mock.calls[1]![0]).toBeCloseTo(50 * U * WORLD_CAMERA_MOTION.zoomOut);
        expect(rig.dollyTo.mock.calls[1]![2]).toBe(300);
        expect(rig.zoomBy).not.toHaveBeenCalled();
        expect(settle).toHaveBeenCalledTimes(2);
    });

    it('keeps the stage\'s zoom step, and no knob or track, without the world model', () => {
        const rig = rigOf();
        const chrome = worldRigChrome(asRig(rig), false, panZoom, () => {});
        chrome.nav('in');
        chrome.nav('out');
        expect(rig.zoomBy.mock.calls.map((c) => c[0])).toEqual([ZOOM_STEP, 1 / ZOOM_STEP]);
        expect(rig.dollyTo).not.toHaveBeenCalled();
        expect(chrome.zoom).toBeUndefined();
        expect(chrome.track).toBeUndefined();
    });

    it('the knob reads worldZoomKnob and the track flies to worldTrackDistance (inverse pair, stage units)', () => {
        const rig = rigOf(70 * U);
        const chrome = worldRigChrome(asRig(rig), true, panZoom, () => {});
        expect(chrome.zoom).toBeCloseTo(worldZoomKnob(70));
        chrome.track!(0.25);
        expect(rig.dollyTo.mock.calls[0]![0]).toBeCloseTo(worldTrackDistance(0.25) * U);
        expect(worldZoomKnob(rig.dollyTo.mock.calls[0]![0] / U)).toBeCloseTo(0.25);
    });
});
