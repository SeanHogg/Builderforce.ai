import { describe, it, expect, vi } from 'vitest';
import { TenantRateLimiterDO } from './TenantRateLimiterDO';

function makeDo() {
  const storage = { get: vi.fn(async () => undefined), put: vi.fn(async () => undefined) };
  const dobj = new TenantRateLimiterDO({ storage } as unknown as DurableObjectState);
  const check = (body: unknown) =>
    dobj.fetch(new Request('https://do/check', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }));
  return { storage, check };
}

describe('TenantRateLimiterDO', () => {
  it('regression: malformed JSON answers 400 instead of throwing', async () => {
    const { check } = makeDo();
    const res = await check('{not json');
    expect(res.status).toBe(400);
  });

  it('regression: does not write storage on every request, and limits behave as before', async () => {
    const { storage, check } = makeDo();
    const results: boolean[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await check({ limit: 3 });
      results.push(((await res.json()) as { allowed: boolean }).allowed);
    }
    expect(results).toEqual([true, true, true, false, false]);
    expect(storage.put).toHaveBeenCalledTimes(1); // once per window, not per request
  });
});
