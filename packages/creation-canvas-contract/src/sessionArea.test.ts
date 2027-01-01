import { describe, expect, it } from 'vitest';
import { SESSION_AREA_MAX, areasOverlap, readSessionArea } from './sessionArea';

const AREA = { x: 10, y: -4, w: 14, h: 10, hue: 200 };

describe('a session\'s area', () => {
  it('is read back as it was written, with nothing else kept', () => {
    expect(readSessionArea({ ...AREA, owner: 'x' })).toEqual(AREA);
    expect(readSessionArea({ off: true, x: 1 })).toEqual({ off: true });
  });

  it.each([null, 'area', {}, { off: false }, { ...AREA, w: 1 }, { ...AREA, h: 1000 }, { ...AREA, x: Number.NaN }, { ...AREA, hue: 400 }, { ...AREA, y: '3' }])(
    'refuses %j', (value) => { expect(readSessionArea(value)).toBeNull(); });

  it('overlaps what it shares ground with, not what it only touches', () => {
    expect(areasOverlap(AREA, { x: 23, y: 0, w: 6, h: 5 })).toBe(true);
    expect(areasOverlap(AREA, { x: 24, y: 0, w: 6, h: 5 })).toBe(false);
  });

  it('regression: areas that touch never overlap by the rounding of their sums', () => {
    // 0.1 + 0.2 is a little more than 0.3.
    expect(areasOverlap({ x: 0.1, y: 0, w: 0.2, h: 5 }, { x: 0.3, y: 0, w: 6, h: 5 })).toBe(false);
    expect(areasOverlap({ ...AREA, w: 14.1 }, { x: 24, y: 0, w: 6, h: 5 })).toBe(true);
  });

  it('regression: one session cannot be given most of the island', () => {
    expect(readSessionArea({ ...AREA, w: SESSION_AREA_MAX, h: SESSION_AREA_MAX })).not.toBeNull();
    expect(readSessionArea({ ...AREA, w: SESSION_AREA_MAX + 1 })).toBeNull();
    expect(SESSION_AREA_MAX).toBeLessThan(100);
  });
});
