import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ recoverIfChunkLoadError: vi.fn(() => true) }));
vi.mock('@/lib/chunkErrorRecovery', () => ({ recoverIfChunkLoadError: mocks.recoverIfChunkLoadError }));

import { useChunkLoadRecovery } from './useChunkLoadRecovery';

const STALE = 'ChunkLoadError: Loading chunk 53615 failed. (error: https://builderforce.ai/_next/static/chunks/53615.90a1a127762d241f.js)';

describe('useChunkLoadRecovery', () => {
  beforeEach(() => mocks.recoverIfChunkLoadError.mockClear());

  it('regression: a docked/guest chat error banner hands its error to the chunk recovery, once per error', () => {
    const { rerender } = renderHook(({ error }) => useChunkLoadRecovery(error), { initialProps: { error: '' as unknown } });
    expect(mocks.recoverIfChunkLoadError).not.toHaveBeenCalled();
    rerender({ error: STALE });
    expect(mocks.recoverIfChunkLoadError).toHaveBeenCalledWith(STALE);
    rerender({ error: STALE });
    expect(mocks.recoverIfChunkLoadError).toHaveBeenCalledTimes(1);
  });
});
