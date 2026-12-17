import { describe, expect, it } from 'vitest';
import { canvasExitTarget } from './useExitToBoard';

describe('canvasExitTarget — where closing a surface lands', () => {
  it('regression: in the media lens, closing a deep-linked World panel (?surface=insights, no origin) returns to the World, not the flat board', () => {
    expect(canvasExitTarget('media', 'insights', null)).toBe('room');
    expect(canvasExitTarget('media', 'chat', undefined)).toBe('room');
  });

  it('regression: in the canvas lens, a deep-linked World panel closes to the World too', () => {
    expect(canvasExitTarget('canvas', 'insights', null)).toBe('room');
  });

  it('closes to the recorded origin when there is one', () => {
    expect(canvasExitTarget('media', 'insights', 'knowledge')).toBe('knowledge');
    expect(canvasExitTarget('canvas', 'site', 'graph')).toBe('graph');
  });

  it('keeps the lens exit for a surface drawn on its own (an object opened with no origin)', () => {
    // The media lens's entry view is the flat board.
    expect(canvasExitTarget('media', 'timeline', null)).toBe('graph');
  });
});
