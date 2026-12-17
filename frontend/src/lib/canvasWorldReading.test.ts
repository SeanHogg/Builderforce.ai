import { describe, expect, it } from 'vitest';
import { boardCanvasSurfaces, canvasWorldReading } from './canvasSurfaces';

/** There is ONLY the World: every board surface is an object in it, opened in its ONE object panel, never a page over it. */
describe('canvasWorldReading', () => {
  it('regression: every board surface but the flat board reads in the World, whoever opened it (a deep link included)', () => {
    for (const { id } of boardCanvasSurfaces()) {
      if (id === 'graph') continue;
      expect(canvasWorldReading(id, null), id).toBe(id === 'knowledge' ? 'knowledge' : 'room');
      expect(canvasWorldReading(id, 'room'), id).toBe(id === 'knowledge' ? 'knowledge' : 'room');
      expect(canvasWorldReading(id), id).toBe(id === 'knowledge' ? 'knowledge' : 'room');
    }
  });

  it('regression: a surface opened from the World\'s knowledge reading stays in it', () => {
    expect(canvasWorldReading('insights', 'knowledge')).toBe('knowledge');
    expect(canvasWorldReading('chat', 'knowledge')).toBe('knowledge');
    expect(canvasWorldReading('site', 'knowledge')).toBe('knowledge');
  });

  it('regression: the flat board is drawn on its own, and an object opened from it returns to it', () => {
    expect(canvasWorldReading('graph', null)).toBeNull();
    expect(canvasWorldReading('graph', 'room')).toBeNull();
    expect(canvasWorldReading('site', 'graph')).toBeNull();
    expect(canvasWorldReading('page', null)).toBeNull();
  });

  it('regression: an object the World opened reads in the World', () => {
    expect(canvasWorldReading('site', 'room')).toBe('room');
    expect(canvasWorldReading('timeline', 'room')).toBe('room');
  });
});
