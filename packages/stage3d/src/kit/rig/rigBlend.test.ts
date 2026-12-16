import { describe, expect, it } from 'vitest';
import type { OrbitState } from './rigPose';
import { blendOrbit } from './rigMath';

const FROM: OrbitState = { tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 40, distance: 100, fov: 40 };
const TO: OrbitState = { tx: 10, ty: 2, tz: -4, yaw: 90, pitch: 80, distance: 400, fov: 50 };

describe('the orbit blend without per-frame allocation', () => {
    it('regression: a flight writes every frame into the one object it is handed, never into its ends', () => {
        const out = { ...FROM };
        const a = blendOrbit(FROM, TO, 0.25, out);
        const b = blendOrbit(FROM, TO, 0.75, out);
        expect(a).toBe(out);
        expect(b).toBe(out);
        expect(out).toEqual(blendOrbit(FROM, TO, 0.75));
        expect(FROM).toEqual({ tx: 0, ty: 0, tz: 0, yaw: 0, pitch: 40, distance: 100, fov: 40 });
        expect(TO.distance).toBe(400);
    });

    it('regression: without an out object it still returns a fresh orbit (callers that keep the result are safe)', () => {
        const one = blendOrbit(FROM, TO, 0.5), two = blendOrbit(FROM, TO, 0.5);
        expect(one).not.toBe(two);
        expect(one).toEqual(two);
        expect(one).not.toBe(FROM);
    });
});
