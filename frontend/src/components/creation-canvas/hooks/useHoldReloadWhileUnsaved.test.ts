// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { recoverFromChunkError } from '@/lib/chunkErrorRecovery';
import { boardHasUnsavedWork, useHoldReloadWhileUnsaved } from './useHoldReloadWhileUnsaved';

const refs = (current: string, saved: string, inFlight = false) => ({
  currentGraphRef: { current }, lastSavedGraphRef: { current: saved }, saveInFlightRef: { current: inFlight },
});
const staleChunk = () => Object.assign(new Error('Loading chunk 1 failed.\n(error: https://builderforce.ai/_next/static/chunks/1.a.js)'), { name: 'ChunkLoadError' });

describe('boardHasUnsavedWork', () => {
  it('an uncommitted edit or a save in flight is unsaved work; a saved or not-yet-read board is not', () => {
    expect(boardHasUnsavedWork(refs('{"nodes":[1]}', '{"nodes":[]}'))).toBe(true);
    expect(boardHasUnsavedWork(refs('{"nodes":[]}', '{"nodes":[]}', true))).toBe(true);
    expect(boardHasUnsavedWork(refs('{"nodes":[]}', '{"nodes":[]}'))).toBe(false);
    expect(boardHasUnsavedWork(refs('', ''))).toBe(false);
  });
});

describe('useHoldReloadWhileUnsaved', () => {
  let reload: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    sessionStorage.clear();
    reload = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
    vi.stubGlobal('caches', { keys: async () => [], delete: vi.fn() });
  });

  it('regression: a stale-chunk recovery on a board with an unsaved edit raises the notice instead of reloading, and keeps its one reload', async () => {
    const board = refs('{"nodes":[1]}', '{"nodes":[]}');
    const { unmount } = renderHook(() => useHoldReloadWhileUnsaved(board));
    expect(await recoverFromChunkError(false, staleChunk())).toBe('notice');
    expect(reload).not.toHaveBeenCalled();

    // Saved: the same incident may now reload (the held attempt did not spend it).
    board.lastSavedGraphRef.current = board.currentGraphRef.current;
    expect(await recoverFromChunkError(false, staleChunk())).toBe('reloading');
    expect(reload).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('a person\'s own Reload is never held', async () => {
    const { unmount } = renderHook(() => useHoldReloadWhileUnsaved(refs('{"a":1}', '')));
    expect(await recoverFromChunkError(true, staleChunk())).toBe('reloading');
    unmount();
  });
});
