import { describe, expect, it } from 'vitest';
import { boardExtentOf, canvasKindFootprint, readBoardExtent, storedObjectBox } from './objectFootprint';

describe('the size of a board', () => {
  it('regression: is the box round its objects with their own sizes, by kind for one that was never given any', () => {
    const note = canvasKindFootprint('note');
    expect(boardExtentOf([])).toBeNull();
    expect(boardExtentOf([
      storedObjectBox({ kind: 'note', canvasData: { x: -3, y: 9, w: 500, h: 40 } }),
      storedObjectBox({ kind: 'note', canvasData: { x: 400, y: 20 } }),
      storedObjectBox({ kind: 'note', canvasData: { x: 'bad', y: 0 } }),
    ])).toEqual({ minX: -3, minY: 9, maxX: 400 + note.width, maxY: 20 + note.height });
    expect(storedObjectBox({ kind: 'evaluation' })).toEqual({ x: 0, y: 0, ...canvasKindFootprint('evaluation') });
  });

  it('is read back as it was stored, and nothing else is', () => {
    const extent = { minX: -3, minY: 9, maxX: 660, maxY: 200 };
    expect(readBoardExtent({ ...extent, more: 1 })).toEqual(extent);
    for (const value of [null, undefined, 'x', {}, { ...extent, maxX: '660' }, { ...extent, maxX: Number.NaN }, { ...extent, maxX: -4 }]) expect(readBoardExtent(value)).toBeNull();
  });
});
