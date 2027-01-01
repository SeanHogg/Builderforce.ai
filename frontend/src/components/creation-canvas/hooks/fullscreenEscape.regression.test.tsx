// @vitest-environment jsdom
/** Escape in full screen does one thing: it used to leave full screen and, unmarked, close the World's open panel as well. */
import { fireEvent, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCanvasDockAndFullscreen } from './useCanvasDockAndFullscreen';

const setFullscreen = vi.hoisted(() => vi.fn());
vi.mock('../canvasBoardSlices', () => ({
  useCanvasRefsSlice: () => ({ autoApplyRef: { current: false }, shellRef: { current: null } }),
  useCanvasSurfaceSlice: () => ({ comparisonModelIds: [], setSurfaceState: vi.fn() }),
  useCanvasViewSlice: () => ({ phoneViewport: false }),
}));
vi.mock('../canvasHostContext', () => ({ useCanvasHost: () => ({ initialSurface: 'board' }) }));
vi.mock('../chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => ({ sessionId: 's' }) }));
vi.mock('../chrome/canvasSessionSlices', () => ({
  useSessionDisplaySlice: () => ({ fullscreen: true, setFullscreen, nativeFullscreenRef: { current: false } }),
  useSessionDockSlice: () => ({ setBrainDock: vi.fn() }),
  useSessionProposalsSlice: () => ({ setAutoApply: vi.fn() }),
}));
afterEach(() => vi.clearAllMocks());

describe('Escape in full screen', () => {
  it('regression: it leaves full screen and marks the key as taken', () => {
    renderHook(() => useCanvasDockAndFullscreen());
    // `fireEvent` answers false when the key was taken.
    expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(false);
    expect(setFullscreen).toHaveBeenCalledWith(false);
  });

  it('regression: a key a menu or field already took leaves full screen alone', () => {
    renderHook(() => useCanvasDockAndFullscreen());
    const take = (event: Event) => event.preventDefault();
    document.body.addEventListener('keydown', take);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    document.body.removeEventListener('keydown', take);
    expect(setFullscreen).not.toHaveBeenCalled();
  });
});
