import { describe, expect, it, vi } from 'vitest';
import { historyListLoading, historyRereadNeeded, waitForHistoryReady } from './historyReady';
import { isRequestTimeout, requestTimeoutError } from '../bridge/requestTimeout';

describe('waitForHistoryReady', () => {
  it('resolves null as soon as the host answers', async () => {
    const ask = vi.fn().mockResolvedValue(true);
    await expect(waitForHistoryReady(ask, isRequestTimeout)).resolves.toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('does not settle while the host has not answered (the store is still opening)', async () => {
    let answer!: (value: unknown) => void;
    const ask = vi.fn(() => new Promise((resolve) => { answer = resolve; }));
    let settled = false;
    const waiting = waitForHistoryReady(ask, isRequestTimeout).then((value) => { settled = true; return value; });
    await Promise.resolve();
    expect(settled).toBe(false);
    answer(true);
    await expect(waiting).resolves.toBeNull();
  });

  it('returns a host refusal as its message instead of waiting forever', async () => {
    const ask = vi.fn().mockRejectedValue(new Error('journal is unreadable'));
    await expect(waitForHistoryReady(ask, isRequestTimeout)).resolves.toBe('journal is unreadable');
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('stops asking once cancelled (the view unmounted)', async () => {
    let cancelled = false;
    const ask = vi.fn(async () => { cancelled = true; throw requestTimeoutError('local.historyReady'); });
    await expect(waitForHistoryReady(ask, isRequestTimeout, () => cancelled)).resolves.toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});

describe('historyRereadNeeded', () => {
  it('re-reads only a first read that failed; a first read that succeeded (or is in flight) is not read twice', () => {
    expect(historyRereadNeeded('')).toBe(false);
    expect(historyRereadNeeded('Request "local.persistence" timed out')).toBe(true);
  });
});

describe('regression: the history shows Loading, not an empty list, while the store is still opening', () => {
  it('asks again after a round-trip timed out on a long first open, and is ready only when the host answers', async () => {
    const ask = vi.fn()
      .mockRejectedValueOnce(requestTimeoutError('local.historyReady'))
      .mockRejectedValueOnce(requestTimeoutError('local.historyReady'))
      .mockResolvedValueOnce(true);
    await expect(waitForHistoryReady(ask, isRequestTimeout)).resolves.toBeNull();
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it('is loading while the store is not readable, even after the first list read finished empty', () => {
    expect(historyListLoading(false, false)).toBe(true);
    expect(historyListLoading(true, false)).toBe(true);
    expect(historyListLoading(true, true)).toBe(true);
    expect(historyListLoading(false, true)).toBe(false);
  });
});
