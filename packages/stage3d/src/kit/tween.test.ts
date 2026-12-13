import { describe, expect, it } from 'vitest';
import { easeInOut, spanOf, STAGGER_MS, STAGGER_STEPS, staggerAt, TWEEN_MS, Tween } from './tween';

describe('easeInOut', () => {
    it('regression: the one ease serves the quad (flat tilt) and the cubic (tween), both landing on 0, 1/2 and 1', () => {
        for (const power of [2, 3]) {
            expect(easeInOut(0, power)).toBe(0);
            expect(easeInOut(0.5, power)).toBeCloseTo(0.5);
            expect(easeInOut(1, power)).toBe(1);
        }
        expect(easeInOut(0.25, 2)).toBeCloseTo(2 * 0.25 ** 2);
        expect(easeInOut(0.75, 2)).toBeCloseTo(1 - ((-2 * 0.75 + 2) ** 2) / 2);
        expect(easeInOut(0.25, 3)).toBeCloseTo(4 * 0.25 ** 3);
    });
});

describe('the placement tween (760 ms, cubic in-out, 45 ms stagger by index)', () => {
    it('one mark runs 760 ms; the whole tween adds the stagger, and 0 (reduced motion) stays 0', () => {
        expect(TWEEN_MS).toBe(760);
        expect(STAGGER_MS).toBe(45);
        expect(spanOf(TWEEN_MS)).toBe(TWEEN_MS + STAGGER_STEPS * STAGGER_MS);
        expect(spanOf(0)).toBe(0);
    });

    it('is eased (cubic in-out) while its linear progress runs straight; both land on 1', () => {
        const t = new Tween();
        t.begin(0, 1000);
        expect(t.at(250)).toBeCloseTo(4 * 0.25 ** 3);
        expect(t.linear).toBeCloseTo(0.25);
        expect(t.at(1000)).toBe(1);
        expect(t.active).toBe(false);
        expect(t.linear).toBe(1);
    });

    it('staggerAt is the shader clock: instance i starts i × 45 ms late (capped), and a landed tween is 1 everywhere', () => {
        const span = spanOf(TWEEN_MS), at = (ms: number, i: number) => staggerAt({ lin: ms / span, span, dur: TWEEN_MS }, i);
        expect(at(STAGGER_MS, 1)).toBeCloseTo(0);
        expect(at(STAGGER_MS + TWEEN_MS / 2, 1)).toBeCloseTo(0.5);
        expect(at(STAGGER_STEPS * STAGGER_MS, 99)).toBeCloseTo(0);
        expect(staggerAt({ lin: 1, span, dur: TWEEN_MS }, 5)).toBe(1);
    });
});
