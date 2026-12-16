import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { RigController, WALK_PITCH } from '../kit/rig/rig';
import { clearKeys } from '../walk/walkerInput';
import { useRigWalk } from './useRigWalk';

const ORBIT_RIG = {
    home: { position: [0, 0, 0] as const, target: [0, 0, 0] as const, up: [0, 1, 0] as const },
    depth: { tilt: [5, 89] as [number, number], orbit: true },
    view: { yaw: 0, pitch: 40, distance: 900, fov: 40, radius: 5000 },
};
const GROUND_RIG = { home: { position: [0, 1000, 0] as const, target: [0, 0, 0] as const, up: [0, 0, -1] as const }, depth: { tilt: [0, 60] as [number, number], orbit: false } };

function homed(rig: typeof ORBIT_RIG | typeof GROUND_RIG): RigController {
    const r = new RigController();
    r.setHome({ cx: 0, cz: 0, zoom: 1 }, rig, 800, 600, 0, 0);
    return r;
}
const press = (code: string, target: EventTarget = window): void => { target.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })); };
const opts = (over: Partial<Parameters<typeof useRigWalk>[1]> = {}) => ({ active: true, speed: 100, reducedMotion: true, invalidate: () => {}, ...over });
const frames = async (): Promise<void> => { await new Promise(r => setTimeout(r, 60)); };

afterEach(() => { clearKeys(); vi.restoreAllMocks(); });

describe('useRigWalk', () => {
    it('drops to the low pose and moves the target forward (−z at yaw 0) while W is held, then stops on release', async () => {
        const rig = homed(ORBIT_RIG);
        renderHook(() => useRigWalk(rig, opts()));
        expect(rig.currentOrbit.pitch).toBeLessThan(40);
        const z0 = rig.currentOrbit.tz;
        press('KeyW');
        await frames();
        expect(rig.currentOrbit.tz).toBeLessThan(z0);
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
        await frames();
        const z1 = rig.currentOrbit.tz;
        await frames();
        expect(rig.currentOrbit.tz).toBe(z1);
    });

    it('strafes right (+x at yaw 0) on D', async () => {
        const rig = homed(ORBIT_RIG);
        renderHook(() => useRigWalk(rig, opts()));
        const x0 = rig.currentOrbit.tx;
        press('KeyD');
        await frames();
        expect(rig.currentOrbit.tx).toBeGreaterThan(x0);
    });

    it('ignores keys typed into a field', async () => {
        const rig = homed(ORBIT_RIG);
        renderHook(() => useRigWalk(rig, opts()));
        const input = document.createElement('input');
        document.body.appendChild(input);
        const z0 = rig.currentOrbit.tz;
        press('KeyW', input);
        await frames();
        expect(rig.currentOrbit.tz).toBe(z0);
        input.remove();
    });

    it('regression: third person — the walk pitches to the mockup\'s walking pitch and the walker stands at the target', () => {
        const rig = homed(ORBIT_RIG);
        const { unmount } = renderHook(() => useRigWalk(rig, opts()));
        expect(rig.currentOrbit.pitch).toBeCloseTo(WALK_PITCH, 12);
        expect(rig.walker).toEqual({ x: rig.currentOrbit.tx, z: rig.currentOrbit.tz, heading: rig.currentOrbit.yaw, moving: false });
        unmount();
        expect(rig.walker).toBeNull();
    });

    it('regression: the walker is moving while a key is held, and stops with it', async () => {
        const rig = homed(ORBIT_RIG);
        renderHook(() => useRigWalk(rig, opts()));
        press('KeyW');
        await frames();
        expect(rig.walker?.moving).toBe(true);
        expect(rig.walker?.z).toBe(rig.currentOrbit.tz);
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
        await frames();
        expect(rig.walker?.moving).toBe(false);
    });

    it('asks to exit on a ground rig', () => {
        const onExit = vi.fn();
        renderHook(() => useRigWalk(homed(GROUND_RIG), opts({ onExit })));
        expect(onExit).toHaveBeenCalledTimes(1);
    });
});
