import { describe, expect, it } from 'vitest';
import { effectiveCanvasPromptPlacement } from './canvasPromptPlacement';

describe('effectiveCanvasPromptPlacement', () => {
  it.each([
    [false, false, false, 'closed'],
    [false, false, true, 'docked'],
    [false, true, false, 'docked'],
    [true, true, true, 'closed'],
    [true, false, true, 'closed'],
  ] as const)('host %s, chat surface %s, open dock %s gives %s', (hostOwnsSurface, brainIsSurface, brainDockDrawn, expected) => {
    expect(effectiveCanvasPromptPlacement({ hostOwnsSurface, brainIsSurface, brainDockDrawn })).toBe(expected);
  });
});
