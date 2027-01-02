// @vitest-environment jsdom
/** regression: the ground the camera was last sent over decides the resting view, whatever the stage does meanwhile, until somebody moves the camera. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RigController, bindRig, now, type CameraModel } from '@builderforce/stage3d/kit';
import { U } from '../../../compute/tasks/placement/levelGeometry';
import type { StageBus } from '../../anchor/stageBus';
import { enteringOf, overviewOf } from './overview';
import { arrivedOnStage, noteEntered, surveyNow } from './surveyed';
import { SETTLED_MS, useSettledView } from './useSettledView';
import { keepSurveyed } from './useWholeView';
import { surveyGround, worldCameraOf } from './worldCamera';

/** Any lean the World asks for is within its reach. */
const MODEL: CameraModel = {
    distance: [10, 200 * U], pitch: [12, 88], lean: [-60, 60], pitchAt: () => 60, extrudeAt: () => 1,
    flat: 200 * U, solid: 50 * U, turnDegPerPx: 0.5, leanDegPerPx: 0.25, wheelRate: 0.001,
};
const HOME = { cx: 0, cz: 0, zoom: 1 };
const ORBIT = {
    home: { position: [0, 0, 0] as const, target: [0, 0, 0] as const, up: [0, 1, 0] as const },
    depth: { tilt: [5, 89] as [number, number], orbit: true }, view: { yaw: 0, pitch: 60, distance: 40 * U, fov: 40 },
};
const AREA = { x: 40, z: 30, width: 30, depth: 10 }, WHOLE = { x: 0, z: 20, width: 120, depth: 70 };
const WIDE = { width: 1600, height: 1000 }, BESIDE_BRAIN = { width: 1100, height: 1000 };

const unbind: (() => void)[] = [];
afterEach(() => { vi.useRealTimers(); for (const off of unbind.splice(0)) off(); });

/** A stage with a real rig, whose flights take a while. */
function stage({ width, height } = WIDE, bound = true) {
    const rig = new RigController(), frames = new Set<() => void>();
    const bus = { projector: null, invalidate: () => undefined, onFrame: (fn: () => void) => { frames.add(fn); return () => frames.delete(fn); } } as unknown as StageBus;
    rig.motionMs = 800;
    const mount = () => {
        rig.setCameraModel(MODEL);
        rig.setHome(HOME, ORBIT, width, height, 0, 0);
        unbind.push(bindRig(bus, rig));
    };
    if (bound) mount();
    return { rig, bus, mount, frame: () => { for (const fn of frames) fn(); } };
}

function expectOver(rig: RigController, { x, z, distance, pitch }: ReturnType<typeof enteringOf>) {
    const rests = rig.resting;
    expect(rests.tx / U).toBeCloseTo(x, 3);
    expect(rests.tz / U).toBeCloseTo(z, 3);
    expect(rests.distance / U).toBeCloseTo(distance, 3);
    expect(rests.pitch).toBeCloseTo(pitch, 3);
}

it('regression: a session entered while the stage is made narrower for the docked Brain is still what the camera comes to rest over, leaning', () => {
    const { rig, bus } = stage();
    surveyGround(bus, WHOLE);
    worldCameraOf(bus).enter!(AREA);
    expect(rig.tweening).toBe(true);
    rig.resize(HOME, BESIDE_BRAIN.width, BESIDE_BRAIN.height);
    keepSurveyed(bus);
    expectOver(rig, enteringOf(AREA, BESIDE_BRAIN));
    rig.tick(now() + 60_000);
    expect(rig.tweening).toBe(false);
    expectOver(rig, enteringOf(AREA, BESIDE_BRAIN));
    expect(rig.currentOrbit.pitch).toBeLessThan(60);
});

it('regression: a panel that opens beside the session, or a stage of another size later on, frames it again', () => {
    const { rig, bus } = stage();
    worldCameraOf(bus).enter!(AREA);
    rig.tick(now() + 60_000);
    keepSurveyed(bus, 0.4);
    expectOver(rig, enteringOf(AREA, WIDE, 0.4));
    rig.resize(HOME, BESIDE_BRAIN.width, BESIDE_BRAIN.height);
    keepSurveyed(bus);
    expectOver(rig, enteringOf(AREA, BESIDE_BRAIN, 0.4));
});

it('regression: once the person moved the camera, no new size takes their view from them', () => {
    const { rig, bus } = stage();
    surveyGround(bus, WHOLE);
    rig.tick(now() + 60_000);
    rig.zoomBy(2);
    expect(surveyNow(bus)).toBeNull();
    const theirs = { ...rig.resting };
    rig.resize(HOME, BESIDE_BRAIN.width, BESIDE_BRAIN.height);
    keepSurveyed(bus, 0.4);
    expect(rig.resting).toEqual(theirs);
});

it('regression: a session entered before the stage is there is flown to as soon as it is', () => {
    const { rig, bus, mount } = stage(WIDE, false);
    worldCameraOf(bus).enter!(AREA);
    mount();
    keepSurveyed(bus);
    expectOver(rig, enteringOf(AREA, WIDE));
});

it.each([
    ['a look', (camera: ReturnType<typeof worldCameraOf>) => camera.look({ x: 5, z: 7, width: 30 })],
    ['a focus', (camera: ReturnType<typeof worldCameraOf>) => camera.focus({ x: 5, z: 7, width: 30, depth: 10 })],
])('regression: %s that comes after a survey the stage had no size for is what the camera rests at', (_name, go) => {
    const { rig, bus, mount } = stage(WIDE, false), camera = worldCameraOf(bus);
    camera.enter!(AREA);
    mount();
    go(camera);
    const asked = { ...rig.resting };
    expect(asked.tx / U).toBeCloseTo(5, 3);
    keepSurveyed(bus);
    expect(rig.resting).toEqual(asked);
});

it('regression: the view over the whole World is nobody\'s own view to keep, and the person\'s next move is', () => {
    vi.useFakeTimers();
    const { rig, bus, frame } = stage(), onView = vi.fn();
    rig.motionMs = 0;
    renderHook(() => useSettledView(bus, worldCameraOf(bus), onView));
    const settle = () => act(() => { frame(); vi.advanceTimersByTime(SETTLED_MS + 1); });
    settle();
    surveyGround(bus, WHOLE);
    rig.tick(now() + 60_000);
    expectOver(rig, overviewOf(WHOLE, WIDE));
    settle();
    rig.resize(HOME, BESIDE_BRAIN.width, BESIDE_BRAIN.height);
    keepSurveyed(bus);
    rig.tick(now() + 60_000);
    settle();
    expect(onView).not.toHaveBeenCalled();
    rig.zoomBy(2);
    settle();
    expect(onView).toHaveBeenCalledTimes(1);
});

it('regression: a session the person entered in a World was entered there, also when its project\'s stage takes the place of the empty lot\'s', () => {
    const { bus: lot } = stage(), { bus: city } = stage(), shell = {};
    noteEntered(lot, null, shell);
    noteEntered(city, 'a', shell);
    expect(worldCameraOf(city).arriving).toBe(true);
    // Another World, opened on the session itself: both of its stages say so.
    const { bus: directLot } = stage(), { bus: directCity } = stage(), other = {};
    noteEntered(directLot, 'a', other);
    noteEntered(directCity, 'a', other);
    expect(worldCameraOf(directCity).arriving).toBe(false);
});

it('a stage knows whether the person came to the session on it', () => {
    const { bus } = stage(), { bus: direct } = stage();
    noteEntered(direct, 'a');
    expect(arrivedOnStage(direct)).toBe(false);
    noteEntered(bus, null);
    expect(arrivedOnStage(bus)).toBe(false);
    noteEntered(bus, 'a');
    noteEntered(bus, 'a');
    expect(arrivedOnStage(bus)).toBe(true);
    expect(worldCameraOf(bus).arriving).toBe(true);
    noteEntered(bus, null);
    expect(arrivedOnStage(bus)).toBe(false);
});
