/** The verdict's retry time, read against the real counter. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TenantRateLimiterDO } from '../../infrastructure/ratelimit/TenantRateLimiterDO';
import { checkSlidingWindow, type SlidingWindowEnv } from './slidingWindow';

const START = Date.parse('2026-01-01T00:00:00Z');
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: START }); });
afterEach(() => { vi.useRealTimers(); });

function counter(): SlidingWindowEnv {
  const state = { storage: { get: async () => undefined, put: async () => undefined } } as unknown as DurableObjectState;
  const bucket = new TenantRateLimiterDO(state);
  return { TENANT_RATE_LIMITER: { idFromName: (n: string) => n, get: () => bucket } as unknown as DurableObjectNamespace };
}

it.each([[10_000, 7], [60_000, 57]])('regression: a caller refused in a %i ms window is told when the counted call ages out', async (windowMs, wait) => {
  const env = counter();
  expect(await checkSlidingWindow(env, 'k', 1, windowMs)).toMatchObject({ allowed: true });
  vi.setSystemTime(START + 3_000);
  const refused = await checkSlidingWindow(env, 'k', 1, windowMs);
  expect(refused).toMatchObject({ allowed: false, retryAfterSeconds: wait, resetAt: new Date(START + windowMs).toISOString() });
  vi.setSystemTime(START + 3_000 + wait * 1000);
  expect(await checkSlidingWindow(env, 'k', 1, windowMs)).toMatchObject({ allowed: true });
});
