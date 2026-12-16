/** The rig's pure maths (WP-I): the mockup's flight ease and approach, the camera model's coupled pitch, the follow step. */
import { describe, expect, it } from 'vitest';
import { easeInOut } from '../tween';
import type { OrbitState } from './rigPose';
import { TEST_MODEL } from './cameraModel.fixture';
import { approach, blendOrbit, coupledPitch, FLY_DECAY, flyEase, followSettled, followStep, WALK_PITCH } from './rigMath';

const ORBIT: OrbitState = { tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 40, distance: 100, fov: 40 };

describe('the flight ease (the mockup\'s 1 − 0.0015^dt)', () => {
    it('is exactly 0 at the start and 1 at the end, and never leaves 0..1', () => {
        expect(flyEase(0, 0.76)).toBe(0);
        expect(flyEase(1, 0.76)).toBeCloseTo(1, 12);
        expect(flyEase(-1, 0.76)).toBe(0);
        expect(flyEase(2, 0.76)).toBeCloseTo(1, 12);
    });

    it('rises monotonically, fast off the mark (ahead of the shared cubic early on), and settles', () => {
        let last = -1;
        for (let x = 0; x <= 1.0001; x += 0.05) {
            const e = flyEase(x, 0.76);
            expect(e).toBeGreaterThanOrEqual(last);
            last = e;
        }
        expect(flyEase(0.25, 0.76)).toBeGreaterThan(easeInOut(0.25, 3));
        expect(flyEase(0.25, 0.76)).toBeGreaterThan(0.5);
    });

    it('approach closes the mockup\'s share per frame: none for no time, about 95% in half a second', () => {
        expect(approach(0)).toBe(0);
        expect(approach(-1)).toBe(0);
        expect(approach(1 / 60)).toBeCloseTo(1 - Math.pow(FLY_DECAY, 1 / 60), 12);
        expect(approach(0.5)).toBeGreaterThan(0.95);
        expect(approach(0.5)).toBeLessThan(1);
    });
});

describe('the camera model (zoom drives tilt)', () => {
    it('rests at the pitch the distance implies, the distance clamped to the dolly limits', () => {
        expect(coupledPitch(TEST_MODEL, 10, 0)).toBe(30);
        expect(coupledPitch(TEST_MODEL, 200, 0)).toBe(80);
        expect(coupledPitch(TEST_MODEL, 5, 0)).toBe(30); // nearer than the limit reads the limit
        expect(coupledPitch(TEST_MODEL, 999, 0)).toBe(80);
    });

    it('a lean moves off the rest, held inside the pitch limits', () => {
        expect(coupledPitch(TEST_MODEL, 10, 10)).toBe(40);
        expect(coupledPitch(TEST_MODEL, 10, -30)).toBe(12);
        expect(coupledPitch(TEST_MODEL, 200, 30)).toBe(88);
    });

    it('the walk\'s pitch is the mockup\'s third-person 1.1 rad polar angle', () => {
        expect(WALK_PITCH).toBeCloseTo(90 - (1.1 * 180) / Math.PI, 12);
        expect(WALK_PITCH).toBeCloseTo(26.97, 2);
    });
});

describe('the orbit blend', () => {
    it('lands exactly on both ends, turns the short way and dollies geometrically', () => {
        const to = { ...ORBIT, tx: 10, yaw: 350, distance: 400, pitch: 80 };
        expect(blendOrbit(ORBIT, to, 0)).toEqual(ORBIT);
        expect(blendOrbit(ORBIT, to, 1)).toMatchObject({ tx: 10, pitch: 80, distance: 400 });
        expect(blendOrbit(ORBIT, to, 0.5).yaw).toBeCloseTo(-5, 12);
        expect(blendOrbit(ORBIT, to, 0.5).distance).toBeCloseTo(200, 9);
    });
});

describe('the follow step', () => {
    it('closes k of the target gap; heading, distance and pitch only when asked', () => {
        const next = followStep(ORBIT, { x: 10, y: 2, z: -10 }, {}, 0.5);
        expect(next).toMatchObject({ tx: 5, ty: 1, tz: -5, yaw: 0, pitch: 40, distance: 100 });
        const held = followStep(ORBIT, { x: 0, y: 0, z: 0, heading: 90 }, { distance: 50, pitch: 20 }, 0.5);
        expect(held).toMatchObject({ yaw: 45, distance: 75, pitch: 30 });
    });

    it('turns the short way round to a heading', () => {
        expect(followStep({ ...ORBIT, yaw: 350 }, { x: 0, y: 0, z: 0, heading: 10 }, {}, 0.5).yaw).toBeCloseTo(360, 12);
    });

    it('k 1 lands on the pose, which is then settled; a gap is not', () => {
        const pose = { x: 3, y: 0, z: 4, heading: 30 };
        const landed = followStep(ORBIT, pose, { distance: 60 }, 1);
        expect(followSettled(landed, pose, { distance: 60 })).toBe(true);
        expect(followSettled(ORBIT, pose, {})).toBe(false);
        expect(followSettled({ ...landed, distance: 70 }, pose, { distance: 60 })).toBe(false);
    });
});
