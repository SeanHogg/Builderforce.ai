import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  invalidateCached: vi.fn(async (..._a: unknown[]) => undefined),
  invalidateCachedStrict: vi.fn(async (..._a: unknown[]) => undefined),
  invalidateCachedStrictInBackground: vi.fn((..._a: unknown[]) => undefined),
}));

vi.mock('./readThroughCache', async (orig) => ({
  ...(await orig<typeof import('./readThroughCache')>()),
  invalidateCached: (...a: unknown[]) => h.invalidateCached(...a),
  invalidateCachedStrict: (...a: unknown[]) => h.invalidateCachedStrict(...a),
  invalidateCachedStrictInBackground: (...a: unknown[]) => h.invalidateCachedStrictInBackground(...a),
}));

import { invalidateCachedAfterDelete, invalidateCachedStrictAfterRevoke } from './invalidateAfterDelete';
import { LATE_WRITE_RECHECK_MS } from './readThroughCache';

beforeEach(() => {
  h.invalidateCached.mockClear();
  h.invalidateCachedStrict.mockReset();
  h.invalidateCachedStrict.mockImplementation(async () => undefined);
  h.invalidateCachedStrictInBackground.mockClear();
});

describe('invalidateCachedStrictAfterRevoke', () => {
  it('regression: the strict drop runs first, then a strict drop of the SAME key is scheduled LATE_WRITE_RECHECK_MS later', async () => {
    const order: string[] = [];
    h.invalidateCachedStrict.mockImplementationOnce(async () => { order.push('strict'); });
    h.invalidateCachedStrictInBackground.mockImplementationOnce(() => { order.push('later'); });
    const env = { AUTH_CACHE_KV: undefined } as unknown as Parameters<typeof invalidateCachedStrictAfterRevoke>[0];

    await invalidateCachedStrictAfterRevoke(env, 'member:3:u1');

    expect(order).toEqual(['strict', 'later']);
    expect(h.invalidateCachedStrict).toHaveBeenCalledWith(env, 'member:3:u1');
    expect(h.invalidateCachedStrictInBackground).toHaveBeenCalledWith(env, 'member:3:u1', LATE_WRITE_RECHECK_MS);
    // The lenient drop is never used for a revoke: a refused delete must surface.
    expect(h.invalidateCached).not.toHaveBeenCalled();
  });

  it('regression: a strict drop that fails rethrows, and no background drop is scheduled', async () => {
    const refused = new Error('KV refused the delete');
    h.invalidateCachedStrict.mockRejectedValueOnce(refused);

    await expect(invalidateCachedStrictAfterRevoke(undefined, 'k')).rejects.toBe(refused);
    expect(h.invalidateCachedStrictInBackground).not.toHaveBeenCalled();
  });
});

describe('invalidateCachedAfterDelete', () => {
  it('regression: drops the key now, then schedules a strict drop of the SAME key LATE_WRITE_RECHECK_MS later', async () => {
    const env = { AUTH_CACHE_KV: undefined } as unknown as Parameters<typeof invalidateCachedAfterDelete>[0];
    await invalidateCachedAfterDelete(env, 'some-key:1');
    expect(h.invalidateCached).toHaveBeenCalledTimes(1);
    expect(h.invalidateCached).toHaveBeenCalledWith(env, 'some-key:1');
    expect(h.invalidateCachedStrictInBackground).toHaveBeenCalledTimes(1);
    expect(h.invalidateCachedStrictInBackground).toHaveBeenCalledWith(env, 'some-key:1', LATE_WRITE_RECHECK_MS);
    expect(LATE_WRITE_RECHECK_MS).toBeGreaterThan(0);
  });

  it('regression: the immediate drop has happened before the background drop is scheduled', async () => {
    const order: string[] = [];
    h.invalidateCached.mockImplementationOnce(async () => { order.push('now'); });
    h.invalidateCachedStrictInBackground.mockImplementationOnce(() => { order.push('later'); });
    await invalidateCachedAfterDelete(undefined, 'k');
    expect(order).toEqual(['now', 'later']);
  });
});
