// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, fireEvent, waitFor } from '@testing-library/react';
import GlobalError from './global-error';
import * as recovery from '@/lib/chunkErrorRecovery';
import * as reportError from '@/lib/reportError';

vi.mock('./globals.css', () => ({}));
vi.mock('@/lib/reportError', () => ({ reportRenderCrash: vi.fn() }));
vi.mock('@/lib/chunkErrorRecovery', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/chunkErrorRecovery')>();
  return { ...actual, recoverFromChunkError: vi.fn(async () => {}) };
});

/** Copy is the passthrough key under the global next-intl mock (src/test/setup.ts). */
describe('global-error', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it('regression: a chunk error starts recovery and shows the recovering UI', () => {
    const error = Object.assign(new Error('Loading chunk 91479 failed.'), { name: 'ChunkLoadError' });
    const { getByText } = render(<GlobalError error={error} reset={vi.fn()} />);
    expect(recovery.recoverFromChunkError).toHaveBeenCalledTimes(1);
    expect(getByText('chunkError.recovering')).toBeTruthy();
    expect(reportError.reportRenderCrash).toHaveBeenCalledWith(error, expect.objectContaining({ boundary: 'global-error' }));
  });

  it('regression: with the app unreachable it says so instead of "updating", and recovers again once back online', async () => {
    vi.mocked(recovery.recoverFromChunkError).mockResolvedValueOnce('offline');
    const error = Object.assign(new Error('Loading chunk 91479 failed.'), { name: 'ChunkLoadError' });
    const { findByText, queryByText } = render(<GlobalError error={error} reset={vi.fn()} />);
    expect(await findByText('chunkError.offlineBody')).toBeTruthy();
    expect(queryByText('chunkError.recovering')).toBeNull();
    act(() => { window.dispatchEvent(new Event('online')); });
    await waitFor(() => expect(recovery.recoverFromChunkError).toHaveBeenCalledTimes(2));
  });

  it('any other error is reported and "Try again" calls reset', () => {
    const reset = vi.fn();
    const error = new Error('Cannot read properties of undefined');
    const { getByText } = render(<GlobalError error={error} reset={reset} />);
    expect(recovery.recoverFromChunkError).not.toHaveBeenCalled();
    expect(reportError.reportRenderCrash).toHaveBeenCalledWith(error, expect.objectContaining({ boundary: 'global-error' }));
    fireEvent.click(getByText('chunkError.tryAgain'));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
