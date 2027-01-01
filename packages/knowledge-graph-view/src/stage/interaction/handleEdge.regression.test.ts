/** A badge's button is larger than its drawing: near a side of a phone's stage ("Visitors: Open") it used to run off it. */
import { describe, expect, it } from 'vitest';
import { fitHandles, type HandleView } from './handleLayout';

const view: HandleView = { width: 332, height: 480, pxPerWorld: 10 };
const at = (x: number, side: number) => fitHandles([{ key: 'visitors', x, y: 240, verbWidth: 64, asked: false }], view, [], side)[0];

describe('a handle near a side of the stage', () => {
    it('regression: its whole button is on the stage, for a mouse (32px) and a finger (44px)', () => {
        for (const side of [32, 44]) for (const x of [12, 318, 322]) {
            const placed = at(x, side)!;
            expect(placed.left - side / 2, `${side}px at ${x}`).toBeGreaterThanOrEqual(0);
            expect(placed.left + side / 2, `${side}px at ${x}`).toBeLessThanOrEqual(view.width);
        }
    });

    it('regression: away from the sides it stays on its point', () => {
        expect(at(160, 44)!.left).toBe(160);
    });
});

describe('two handles side by side', () => {
    const pair = (apart: number, side?: number) => fitHandles([0, apart].map((dx, i) => ({ key: `${i}`, x: 150 + dx, y: 240, verbWidth: 64, asked: false })), view, [], side);

    it('regression: a finger\'s buttons never lie on each other, however small the badges are drawn', () => {
        for (const side of [40, 44]) for (const apart of [6, 28, 36]) {
            const [a, b] = pair(apart, side);
            if (!b) continue;
            expect(Math.abs(a!.left - b.left) >= side || Math.abs(a!.top - b.top) >= side, `${side}px, ${apart}px apart`).toBe(true);
        }
        expect(pair(28, 40)).toHaveLength(2);
    });

    it('regression: for a mouse they stand where they did, clear of each other\'s drawing alone', () => {
        for (const apart of [6, 28, 36, 70]) expect(pair(apart, 32)).toEqual(pair(apart));
        // Two verbs (64px) drawn 70px apart share a line.
        const [a, b] = pair(70, 32);
        expect(b!.top).toBe(a!.top);
    });
});
