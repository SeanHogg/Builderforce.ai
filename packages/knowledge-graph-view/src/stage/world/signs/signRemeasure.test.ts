// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { applySignWrites, SignSizes } from './signFrame';

describe('a sign the write pass resized asks for its next frame', () => {
    it('regression: showing a hidden sign or flipping its size flag reports a re-measure (the stage draws on demand); an unchanged write does not', () => {
        const sizes = new SignSizes(vi.fn(() => ({ width: 0, height: 0 })));
        const el = document.createElement('div');
        el.hidden = true;
        sizes.get(el);
        expect(applySignWrites([{ el, hidden: false, at: { x: 1, y: 1 } }], sizes)).toBe(true);
        expect(applySignWrites([{ el, hidden: false, at: { x: 2, y: 1 } }], sizes)).toBe(false);
        expect(applySignWrites([{ el, hidden: false, at: { x: 2, y: 1 }, flag: { name: 'far', on: true } }], sizes)).toBe(true);
        expect(applySignWrites([{ el, hidden: true }], sizes)).toBe(false);
    });
});
