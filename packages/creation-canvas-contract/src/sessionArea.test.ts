import { describe, expect, it } from 'vitest';
import { areasOverlap, boardExtentOf, readSessionArea } from './sessionArea';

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

  it('measures a board by its objects\' corners', () => {
    expect(boardExtentOf([])).toBeNull();
    expect(boardExtentOf([{ x: 5, y: 9 }, { x: -3, y: 40 }, { x: Number.NaN, y: 0 }])).toEqual({ minX: -3, minY: 9, maxX: 5, maxY: 40 });
  });
});
