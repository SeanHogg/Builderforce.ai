import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import { bumpKvCounter, readKvCounter, secondsUntilNextUtcMonth, utcMonthKey } from './kvCounter';
import {
  addKeySpentCents, apiKeySpendKey, apiRequestCountKey, countApiRequest, nextMonthResetIso, peekNextRequestNumber, readKeySpentCents,
} from '../apiWallet/apiCounters';

/** An in-memory KV with the two calls the counter makes. */
function fakeEnv(over: { failPut?: boolean } = {}): { env: Env; store: Map<string, string>; put: ReturnType<typeof vi.fn> } {
  const store = new Map<string, string>();
  const put = vi.fn(async (key: string, value: string) => {
    if (over.failPut) throw new Error('kv down');
    store.set(key, value);
  });
  const env = { AUTH_CACHE_KV: { get: async (key: string) => store.get(key) ?? null, put } } as unknown as Env;
  return { env, store, put };
}

describe('kvCounter', () => {
  it('reads 0 for an unset key and with no KV bound', async () => {
    expect(await readKvCounter(fakeEnv().env, 'k')).toBe(0);
    expect(await readKvCounter({} as Env, 'k')).toBe(0);
    expect(await readKvCounter(undefined, 'k')).toBe(0);
  });

  it('adds to the running total and writes it with a TTL of at least a minute', async () => {
    const { env, put } = fakeEnv();
    expect(await bumpKvCounter(env, 'k', 2, 5)).toBe(2);
    expect(await bumpKvCounter(env, 'k', 3, 5)).toBe(5);
    expect(put).toHaveBeenLastCalledWith('k', '5', { expirationTtl: 60 });
  });

  it('with no KV bound it is inert', async () => {
    expect(await bumpKvCounter({} as Env, 'k', 1, 100)).toBe(0);
  });

  it('regression: a failed write is reported, never thrown', async () => {
    const { env } = fakeEnv({ failPut: true });
    await expect(bumpKvCounter(env, 'k', 1, 100)).resolves.toBe(1);
  });

  it('keys months as YYYYMM and counts down to the first of the next UTC month plus a day', () => {
    const now = new Date(Date.UTC(2026, 11, 31, 23, 0, 0));
    expect(utcMonthKey(now)).toBe('202612');
    expect(secondsUntilNextUtcMonth(now)).toBe(3600 + 24 * 3600);
  });
});

describe('apiCounters', () => {
  it('the request ordinal starts at 1 and counts up per tenant per month', async () => {
    const { env } = fakeEnv();
    expect(await peekNextRequestNumber(env, 5)).toBe(1);
    expect(await countApiRequest(env, 5)).toBe(1);
    expect(await countApiRequest(env, 5)).toBe(2);
    expect(await peekNextRequestNumber(env, 5)).toBe(3);
    expect(await peekNextRequestNumber(env, 6)).toBe(1);
  });

  it('regression: with no KV bound a call is the first of its tier, never ordinal 0', async () => {
    expect(await countApiRequest({} as Env, 5)).toBe(1);
  });

  it('adds settled cents to the key month total; zero and negative add nothing', async () => {
    const { env, put } = fakeEnv();
    await addKeySpentCents(env, 'k1', 12);
    await addKeySpentCents(env, 'k1', 0);
    await addKeySpentCents(env, 'k1', -3);
    expect(await readKeySpentCents(env, 'k1')).toBe(12);
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('keys are scoped by month and subject', () => {
    const now = new Date(Date.UTC(2026, 0, 5));
    expect(apiRequestCountKey(9, now)).toBe('api-requests:202601:9');
    expect(apiKeySpendKey('k', now)).toBe('api-key-spend:202601:k');
  });

  it('the budget resets at the first instant of the next UTC month', () => {
    expect(nextMonthResetIso(new Date(Date.UTC(2026, 11, 15)))).toBe('2027-01-01T00:00:00.000Z');
  });
});
