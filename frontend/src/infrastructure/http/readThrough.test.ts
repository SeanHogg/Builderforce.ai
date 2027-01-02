import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clientCacheEpoch, getOrSetClientCached, invalidateClientCache, readClientCached, startClientCacheSession, subscribeClientCacheEpoch,
} from './readThrough';

describe('client read-through cache', () => {
  beforeEach(() => invalidateClientCache('test:'));

  it('coalesces concurrent reads and retains the resolved value', async () => {
    const load = vi.fn(async () => ({ value: 7 }));
    const [a, b] = await Promise.all([
      getOrSetClientCached('test:item', load),
      getOrSetClientCached('test:item', load),
    ]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(readClientCached('test:item')).toBe(a);
  });

  it('expires values according to each caller TTL', async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => load.mock.calls.length);
    expect(await getOrSetClientCached('test:ttl', load, { ttlMs: 30_000 })).toBe(1);
    vi.advanceTimersByTime(30_001);
    expect(await getOrSetClientCached('test:ttl', load, { ttlMs: 30_000 })).toBe(2);
    vi.useRealTimers();
  });

  it('invalidates namespaces and retries failed loads', async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce('ok');
    await expect(getOrSetClientCached('test:group:a', load)).rejects.toThrow('offline');
    expect(await getOrSetClientCached('test:group:a', load)).toBe('ok');
    invalidateClientCache('test:group:');
    expect(readClientCached('test:group:a')).toBeUndefined();
  });

  it('regression: what was read in one session is read afresh in the next', async () => {
    expect(await getOrSetClientCached('test:own', async () => 'A')).toBe('A');
    startClientCacheSession();
    expect(readClientCached('test:own')).toBeUndefined();
    expect(await getOrSetClientCached('test:own', async () => 'B')).toBe('B');
    expect(readClientCached('test:own')).toBe('B');
  });

  it('regression: an answer on its way when another session starts reaches who asked, and is never stored', async () => {
    let answer: (value: string) => void = () => undefined;
    let aborted = true;
    const late = getOrSetClientCached('test:late', (signal) => new Promise<string>((resolve) => {
      answer = (value) => { aborted = signal.aborted; resolve(value); };
    }));
    startClientCacheSession();
    answer('A');
    expect(await late).toBe('A');
    expect(aborted).toBe(false);
    expect(readClientCached('test:late')).toBeUndefined();

    const own = getOrSetClientCached('test:late', async () => 'B');
    expect(await own).toBe('B');
  });

  it('keeps what is the same for everybody', async () => {
    await getOrSetClientCached('test:public', async () => 'catalog', { shared: true });
    startClientCacheSession();
    expect(readClientCached('test:public')).toBe('catalog');
  });

  it('tells who follows it that another session started, once whoever started it is done', async () => {
    const heard = vi.fn();
    const off = subscribeClientCacheEpoch(heard);
    const before = clientCacheEpoch();
    startClientCacheSession();
    expect(clientCacheEpoch()).not.toBe(before);
    expect(heard).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(heard).toHaveBeenCalledOnce();
    off();
    startClientCacheSession();
    await Promise.resolve();
    expect(heard).toHaveBeenCalledOnce();
  });
});
