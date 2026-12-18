/**
 * SEC-G022 follow-up: for ONE release after the bfk v3 → v4 bump, revoking a key also deletes its
 * v3 cache entry, so a rollback to the v3 reader cannot serve a key revoked while v4 was live.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invalidateKeyCache } from './keyResolutionCache';
import { __clearL1CacheForTests } from '../cache/readThroughCache';
import type { Env } from '../../env';

function kvWith(entries: Record<string, unknown>) {
  const store = new Map<string, string>(Object.entries(entries).map(([k, v]) => [k, JSON.stringify(v)]));
  return {
    store,
    get: vi.fn(async (key: string) => { const raw = store.get(key); return raw ? JSON.parse(raw) : null; }),
    put: vi.fn(async (key: string, value: string) => { store.set(key, value); }),
    delete: vi.fn(async (key: string) => { store.delete(key); }),
  };
}

beforeEach(() => __clearL1CacheForTests());

describe('invalidateKeyCache — rollback safety', () => {
  it('regression: revoking a bfk key deletes the v4 AND the previous v3 entry', async () => {
    const kv = kvWith({
      'cache:auth:bfk:v4:abc123': { ok: true, payload: { tenantId: 7 } },
      'cache:auth:bfk:v3:abc123': { ok: true, payload: { tenantId: 7 } },
    });
    const env = { AUTH_CACHE_KV: kv as unknown } as unknown as Env;

    await invalidateKeyCache(env, 'bfk', 'abc123');

    expect(kv.delete).toHaveBeenCalledWith('cache:auth:bfk:v4:abc123');
    expect(kv.delete).toHaveBeenCalledWith('cache:auth:bfk:v3:abc123');
    expect(kv.store.has('cache:auth:bfk:v3:abc123')).toBe(false);
  });

  it('clk keys have no previous version to drop', async () => {
    const kv = kvWith({});
    const env = { AUTH_CACHE_KV: kv as unknown } as unknown as Env;

    await invalidateKeyCache(env, 'clk', 'abc123');

    expect(kv.delete).toHaveBeenCalledWith('cache:auth:clk:abc123');
    expect(kv.delete.mock.calls.some((call) => /:v\d+:/.test(String(call[0])))).toBe(false);
  });
});
