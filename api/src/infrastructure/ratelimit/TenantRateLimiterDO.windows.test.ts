import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantRateLimiterDO } from './TenantRateLimiterDO';

const START = new Date('2026-12-06T10:00:00.000Z');

function makeDo() {
  const storage = { get: vi.fn(async () => undefined), put: vi.fn(async () => undefined) };
  const dobj = new TenantRateLimiterDO({ storage } as unknown as DurableObjectState);
  const check = async (body: unknown) =>
    (await dobj.fetch(new Request('https://do/check', { method: 'POST', body: JSON.stringify(body) }))).json() as Promise<{
      allowed: boolean; current: number; limit: number; resetAt: string; freesAt: string | null;
    }>;
  return { storage, check };
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(START); });
afterEach(() => { vi.useRealTimers(); });

describe('TenantRateLimiterDO windows are data of the call', () => {
  it('regression: freesAt is when the OLDEST counted unit ages out, exact for a long window', async () => {
    const { check } = makeDo();
    const windowMs = 5 * 60 * 60_000;
    await check({ limit: 2, windowMs });
    vi.advanceTimersByTime(60_000);
    await check({ limit: 2, windowMs });
    const refused = await check({ limit: 2, windowMs });
    expect(refused.allowed).toBe(false);
    expect(refused.freesAt).toBe(new Date(START.getTime() + windowMs).toISOString());
  });

  it('reports freesAt null while nothing is counted yet', async () => {
    const { check } = makeDo();
    const refused = await check({ limit: 1, cost: 2 }); // a cost over the limit is refused with an empty window
    expect(refused).toMatchObject({ allowed: false, current: 0, freesAt: null });
  });

  it('keeps the short-window behaviour: one storage write per window, resetAt unchanged', async () => {
    const { check, storage } = makeDo();
    for (let i = 0; i < 5; i++) await check({ limit: 100 });
    expect(storage.put).toHaveBeenCalledTimes(1);
    const next = await check({ limit: 100 });
    expect(next.resetAt).toBe(new Date(START.getTime() + 1_000).toISOString());
  });
});
