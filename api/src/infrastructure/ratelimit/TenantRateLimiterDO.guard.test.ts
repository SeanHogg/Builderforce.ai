import { describe, it, expect, vi } from 'vitest';
import { TenantRateLimiterDO } from './TenantRateLimiterDO';

function makeDo() {
  const storage = { get: vi.fn(async () => undefined), put: vi.fn(async () => undefined) };
  const dobj = new TenantRateLimiterDO({ storage } as unknown as DurableObjectState);
  const check = (raw: string) => dobj.fetch(new Request('https://do/check', { method: 'POST', body: raw }));
  return { storage, check };
}

describe('TenantRateLimiterDO body guard', () => {
  it('regression: an unreadable body is answered by the shared invalid_json guard, without touching storage', async () => {
    const { check, storage } = makeDo();
    for (const raw of ['{not json', '', 'null']) {
      const res = await check(raw);
      expect(res.status, raw).toBe(400);
      expect(await res.json(), raw).toEqual({ ok: false, error: 'invalid_json' });
    }
    expect(storage.get).not.toHaveBeenCalled();
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('still refuses a body with no numeric limit', async () => {
    const { check } = makeDo();
    const res = await check('{"limit":"ten"}');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'limit is required' });
  });

  it('regression: a burst of admitted checks costs one storage write per window, not one per request', async () => {
    const { check, storage } = makeDo();
    for (let i = 0; i < 20; i++) await check('{"limit":100}');
    expect(storage.put).toHaveBeenCalledTimes(1);
  });
});
