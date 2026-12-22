// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { recoverFromChunkError } from '@/lib/chunkErrorRecovery';
import { ChunkErrorRecovery } from './ChunkErrorRecovery';

describe('ChunkErrorRecovery — the "new version" notice', () => {
  let reload: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    reload = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, reload } });
    vi.stubGlobal('caches', { keys: async () => [], delete: vi.fn() });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('regression: when the one auto-reload is already spent it shows a non-blocking notice with Reload, instead of reloading again', async () => {
    render(<ChunkErrorRecovery />);
    expect(screen.queryByText('chunkError.newVersion')).toBeNull();

    const error = Object.assign(new Error('Loading chunk 53615 failed.\n(error: https://builderforce.ai/_next/static/chunks/53615.90a1a127762d241f.js)'), { name: 'ChunkLoadError' });
    sessionStorage.setItem('bf-chunk-reload:https://builderforce.ai/_next/static/chunks/53615.90a1a127762d241f.js', '1');
    await act(async () => { await recoverFromChunkError(false, error); });

    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText('chunkError.newVersion')).toBeTruthy();
    fireEvent.click(screen.getByText('chunkError.reload'));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });
});
