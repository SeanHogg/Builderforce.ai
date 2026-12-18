import { describe, expect, it, vi } from 'vitest';
import { getOrSetCachedWhen } from './readThroughCache';

/** A KV double that records what was written. */
function kv() {
  const store = new Map<string, string>();
  const put = vi.fn(async (key: string, value: string) => { store.set(key, value); });
  const get = vi.fn(async (key: string, type?: string) => {
    const raw = store.get(key);
    if (raw == null) return null;
    return type === 'json' ? JSON.parse(raw) : raw;
  });
  return { env: { AUTH_CACHE_KV: { get, put, delete: vi.fn() } } as never, put };
}

describe('getOrSetCachedWhen', () => {
  it('caches a cacheable value: the second read does not load', async () => {
    const loader = vi.fn(async () => ({ ok: true }));
    expect(await getOrSetCachedWhen(undefined, 'when:ok', loader, () => true)).toEqual({ ok: true });
    expect(await getOrSetCachedWhen(undefined, 'when:ok', loader, () => true)).toEqual({ ok: true });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('returns an uncacheable value to the caller without writing it to L1 or KV', async () => {
    const { env, put } = kv();
    const loader = vi.fn()
      .mockResolvedValueOnce({ error: 'not yet' })
      .mockResolvedValueOnce({ value: 2 });
    const isCacheable = (v: { error?: string }) => !v.error;
    expect(await getOrSetCachedWhen(env, 'when:fail', loader, isCacheable)).toEqual({ error: 'not yet' });
    expect(put).not.toHaveBeenCalled();
    expect(await getOrSetCachedWhen(env, 'when:fail', loader, isCacheable)).toEqual({ value: 2 });
    expect(loader).toHaveBeenCalledTimes(2);
    expect(await getOrSetCachedWhen(env, 'when:fail', loader, isCacheable)).toEqual({ value: 2 });
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('still throws what the loader throws', async () => {
    const boom = new Error('boom');
    await expect(getOrSetCachedWhen(undefined, 'when:throw', async () => { throw boom; }, () => true)).rejects.toBe(boom);
  });
});
