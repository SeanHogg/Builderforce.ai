import { describe, expect, it, vi } from 'vitest';
import { invalidateCachedAll } from './readThroughCache';

describe('invalidateCachedAll', () => {
  it('regression: deletes every key it is given from the L2 KV', async () => {
    const del = vi.fn().mockResolvedValue(undefined);
    const env = { AUTH_CACHE_KV: { delete: del, get: vi.fn(), put: vi.fn() } } as never;
    await invalidateCachedAll(env, ['a:1', 'b:2', 'c:3']);
    const deleted = del.mock.calls.map((c) => String(c[0]));
    for (const key of ['a:1', 'b:2', 'c:3']) expect(deleted.some((d) => d.includes(key))).toBe(true);
  });
});
