import { describe, expect, it } from 'vitest';
import { rigZoom } from './rigZoom';

describe('regression: the stage publishes the zoom the rail knob shows', () => {
    it('is 0 at the farthest limit and 1 at the nearest', () => {
        expect(rigZoom(120, [7, 120])).toBe(0);
        expect(rigZoom(7, [7, 120])).toBe(1);
        expect(rigZoom(63.5, [7, 120])).toBeCloseTo(0.5);
    });

    it('clamps a distance past the limits', () => {
        expect(rigZoom(500, [7, 120])).toBe(0);
        expect(rigZoom(1, [7, 120])).toBe(1);
    });

    it('is absent without limits, so the knob falls back to the depth', () => {
        expect(rigZoom(50, null)).toBeUndefined();
        expect(rigZoom(50, undefined)).toBeUndefined();
        expect(rigZoom(50, [10, 10])).toBeUndefined();
        expect(rigZoom(Number.NaN, [7, 120])).toBeUndefined();
    });
});
