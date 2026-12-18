import { describe, expect, it } from 'vitest';
import { boardCanvasSurfaces, canvasWorldReading } from './canvasSurfaces';

/** There is ONLY the World: every board surface is an object in it, opened in its ONE object panel, never a page over it. */
describe('canvasWorldReading', () => {
  it('regression: every board surface, the Board included, reads in the World, whoever opened it (a deep link included)', () => {
    for (const { id } of boardCanvasSurfaces()) {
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

  it('regression: the Board opens in the World\'s object panel, an object opened from it stays in the World, and only an object with no origin is drawn on its own', () => {
    expect(canvasWorldReading('graph', null)).toBe('room');
    expect(canvasWorldReading('graph', 'room')).toBe('room');
    expect(canvasWorldReading('site', 'graph')).toBe('room');
    expect(canvasWorldReading('page', null)).toBeNull();
  });

  it('regression: an object the World opened reads in the World', () => {
    expect(canvasWorldReading('site', 'room')).toBe('room');
    expect(canvasWorldReading('timeline', 'room')).toBe('room');
  });
});
