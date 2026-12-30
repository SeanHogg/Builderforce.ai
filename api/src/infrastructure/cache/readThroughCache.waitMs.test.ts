import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __clearL1CacheForTests, getOrSetCached, getOrSetCachedWhen } from './readThroughCache';

/** A billed call that takes 25 s: longer than the default 10 s bound on sharing one load. */
const billedLoader = () => vi.fn(() => new Promise<string>((resolve) => { setTimeout(() => resolve('paid once'), 25_000); }));

describe('readThroughCache waitMs', () => {
  beforeEach(() => {
    __clearL1CacheForTests();
    vi.useFakeTimers();
  });
  afterEach(() => { vi.useRealTimers(); });

  it('regression: `waitMs` keeps a slow billed loader shared past the default bound', async () => {
    const loader = billedLoader();
    const answers = Promise.all([1, 2, 3].map(() => getOrSetCached(undefined, 'wait-plain', loader, { waitMs: 60_000 })));
    await vi.advanceTimersByTimeAsync(25_000);
    expect(await answers).toEqual(['paid once', 'paid once', 'paid once']);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('regression: `waitMs` survives the last-known-good option and the conditional read', async () => {
    const stale = billedLoader();
    const conditional = billedLoader();
    const answers = Promise.all([1, 2].flatMap(() => [
      getOrSetCached(undefined, 'wait-stale', stale, { waitMs: 60_000, staleOnUnavailableSeconds: 3_600 }),
      getOrSetCachedWhen(undefined, 'wait-when', conditional, () => true, { waitMs: 60_000 }),
    ]));
    await vi.advanceTimersByTimeAsync(25_000);
    await answers;
    expect(stale).toHaveBeenCalledTimes(1);
    expect(conditional).toHaveBeenCalledTimes(1);
  });
});
