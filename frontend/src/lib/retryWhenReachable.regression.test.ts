// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const probe = vi.hoisted(() => ({ ask: vi.fn<() => Promise<boolean>>() }));
vi.mock('./originReachability', () => ({ isOriginReachable: probe.ask }));

import { RETRY_BASE_MS, RETRY_MAX_MS, retryWhenReachable } from './retryWhenReachable';

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('retryWhenReachable', () => {
  const retry = vi.fn();
  let visibility: DocumentVisibilityState = 'visible';
  let stop = () => {};
  const show = (state: DocumentVisibilityState) => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    retry.mockReset();
    probe.ask.mockReset().mockResolvedValue(false);
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    stop = retryWhenReachable(retry);
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('regression: `online` fires before the network works; the retry still runs once it does, and only once', async () => {
    window.dispatchEvent(new Event('online'));
    await advance(0);
    expect(probe.ask).toHaveBeenCalledTimes(1);
    expect(retry).not.toHaveBeenCalled();

    probe.ask.mockResolvedValue(true);
    await advance(RETRY_BASE_MS * 2);
    expect(retry).toHaveBeenCalledTimes(1);
    await advance(RETRY_MAX_MS * 2);
    window.dispatchEvent(new Event('online'));
    await advance(0);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('regression: with no `online` event ever, it keeps asking with a capped wait until the site is back', async () => {
    await advance(RETRY_MAX_MS * 10);
    const asked = probe.ask.mock.calls.length;
    expect(asked).toBeGreaterThan(9);
    expect(asked).toBeLessThan(18);
    probe.ask.mockResolvedValue(true);
    await advance(RETRY_MAX_MS);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('asks nothing while the tab is hidden, and at once when it is shown again', async () => {
    show('hidden');
    await advance(RETRY_MAX_MS * 3);
    expect(probe.ask).not.toHaveBeenCalled();
    probe.ask.mockResolvedValue(true);
    show('visible');
    await advance(0);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('stop() ends the asking and the listening, and drops an answer still on its way', async () => {
    let answer: (reachable: boolean) => void = () => {};
    probe.ask.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    await advance(RETRY_BASE_MS);
    expect(probe.ask).toHaveBeenCalledTimes(1);
    stop();
    answer(true);
    window.dispatchEvent(new Event('online'));
    show('visible');
    await advance(RETRY_MAX_MS * 3);
    expect(probe.ask).toHaveBeenCalledTimes(1);
    expect(retry).not.toHaveBeenCalled();
  });

  it('regression: a caller that waits for something else than the site asks that instead', async () => {
    stop();
    const ready = vi.fn(async () => false);
    stop = retryWhenReachable(retry, ready);
    await advance(RETRY_BASE_MS);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(retry).not.toHaveBeenCalled();
    ready.mockResolvedValue(true);
    window.dispatchEvent(new Event('online'));
    await advance(0);
    expect(retry).toHaveBeenCalledTimes(1);
    expect(probe.ask).not.toHaveBeenCalled();
  });
});
