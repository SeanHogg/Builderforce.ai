import { describe, expect, it } from 'vitest';
import { coverProbe, fogProbe } from './frameProbe';

const sized = (canvas: HTMLElement) => {
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100, right: 200, bottom: 100, x: 0, y: 0, toJSON: () => ({}) });
    return canvas;
};

describe('the first-frame probe', () => {
    it('regression: names the fog band the frame drew with, or none', () => {
        expect(fogProbe({ near: 1525.4, far: 6725.6 })).toBe('fog=1525..6726');
        expect(fogProbe(null)).toBe('fog=none');
    });

    it('regression: tells a covered canvas from a visible one', () => {
        const canvas = sized(document.createElement('canvas'));
        expect(coverProbe(canvas, () => canvas)).toBe('top=canvas');
        const veil = document.createElement('div');
        veil.className = 'aw-empty-lot extra';
        expect(coverProbe(canvas, () => veil)).toBe('top=div.aw-empty-lot.extra');
        expect(coverProbe(canvas, () => null)).toBe('top=none');
        expect(coverProbe(document.createElement('canvas'), () => canvas)).toBe('top=unsized');
    });
});
