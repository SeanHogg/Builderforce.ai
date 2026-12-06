/**
 * The tenant windows on the REAL `TenantRateLimiterDO` (through a one-instance-per-name namespace
 * double): the windows are data on one counter, memory-first, and a refusal says when it reopens.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUR_MS, MINUTE_MS } from '../../domain/shared/time';
import { PLAN_LIMITS } from '../../domain/tenant/planLimitTable';
import { TenantPlan } from '../../domain/shared/types';
import { TenantRateLimiterDO } from '../../infrastructure/ratelimit/TenantRateLimiterDO';
import {
  admitTenantWindow,
  TENANT_DISPATCHES_PER_WINDOW,
  TENANT_WINDOWS,
  tenantWindowAutoPort,
} from './tenantWindows';

const START = new Date('2026-12-06T10:00:00.000Z');

/** A namespace that builds one real DO per name, each with its own storage double. */
function namespace() {
  const instances = new Map<string, { dobj: TenantRateLimiterDO; storage: { get: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn> } }>();
  const instanceOf = (name: string) => {
    let found = instances.get(name);
    if (!found) {
      const storage = { get: vi.fn(async () => undefined), put: vi.fn(async () => undefined) };
      found = { dobj: new TenantRateLimiterDO({ storage } as unknown as DurableObjectState), storage };
      instances.set(name, found);
    }
    return found;
  };
  const ns = {
    idFromName: (name: string) => name,
    get: (name: string) => ({ fetch: (request: Request) => instanceOf(name).dobj.fetch(request) }),
  } as unknown as DurableObjectNamespace;
  return { env: { TENANT_RATE_LIMITER: ns }, instances, instanceOf };
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(START); });
afterEach(() => { vi.useRealTimers(); });

describe('TENANT_WINDOWS (data)', () => {
  it('defines Auto as a 5-hour window and dispatch as a 5-minute window of 25, on the same counter', () => {
    expect(TENANT_WINDOWS.auto.windowMs).toBe(5 * HOUR_MS);
    expect(TENANT_WINDOWS.dispatch.windowMs).toBe(5 * MINUTE_MS);
    expect(TENANT_DISPATCHES_PER_WINDOW).toBe(25);
    expect(TENANT_WINDOWS.dispatch.limitFor('free')).toBe(25);
    expect(TENANT_WINDOWS.dispatch.limitFor('teams')).toBe(25);
  });

  it('takes the Auto ceiling from the plan table, not from a number of its own', () => {
    expect(TENANT_WINDOWS.auto.limitFor('free')).toBe(PLAN_LIMITS[TenantPlan.FREE].autoRequestsPer5Hours);
    expect(TENANT_WINDOWS.auto.limitFor('pro')).toBe(PLAN_LIMITS[TenantPlan.PRO].autoRequestsPer5Hours);
    expect(TENANT_WINDOWS.auto.limitFor('teams')).toBe(PLAN_LIMITS[TenantPlan.TEAMS].autoRequestsPer5Hours);
  });
});

describe('admitTenantWindow: allow, exhaust, reset', () => {
  it('allows up to the limit, refuses the next, and reopens when the oldest request ages out', async () => {
    const { env } = namespace();
    const limit = TENANT_DISPATCHES_PER_WINDOW;
    for (let i = 0; i < limit; i++) {
      const verdict = await admitTenantWindow(env, 'dispatch', 7);
      expect(verdict).toMatchObject({ allowed: true, used: i + 1, limit });
      vi.advanceTimersByTime(1_000); // one per second, so the first is the oldest
    }
    const refused = await admitTenantWindow(env, 'dispatch', 7);
    expect(refused).toMatchObject({ allowed: false, used: limit, limit });
    // The first request landed at START; it ages out one window later.
    expect(refused?.resetsAt).toBe(new Date(START.getTime() + 5 * MINUTE_MS).toISOString());

    vi.setSystemTime(new Date(START.getTime() + 5 * MINUTE_MS + 1_000));
    expect(await admitTenantWindow(env, 'dispatch', 7)).toMatchObject({ allowed: true });
  });

  it('counts each tenant and each window separately', async () => {
    const { env, instances } = namespace();
    for (let i = 0; i < TENANT_DISPATCHES_PER_WINDOW; i++) await admitTenantWindow(env, 'dispatch', 1);
    expect((await admitTenantWindow(env, 'dispatch', 1))?.allowed).toBe(false);
    expect((await admitTenantWindow(env, 'dispatch', 2))?.allowed).toBe(true); // another tenant
    expect((await admitTenantWindow(env, 'auto', 1, 'free'))?.allowed).toBe(true); // another window
    expect([...instances.keys()].sort()).toEqual(['auto:1', 'dispatch:1', 'dispatch:2']);
  });

  it('holds an Auto request window of 5 hours: a request an hour ago still counts, one 5h01 ago does not', async () => {
    const { env } = namespace();
    const limit = PLAN_LIMITS[TenantPlan.FREE].autoRequestsPer5Hours;
    // Spend the whole window in one go at START.
    for (let i = 0; i < limit; i++) await admitTenantWindow(env, 'auto', 5, 'free');
    vi.setSystemTime(new Date(START.getTime() + HOUR_MS));
    const stillFull = await admitTenantWindow(env, 'auto', 5, 'free');
    expect(stillFull).toMatchObject({ allowed: false, limit });
    expect(stillFull?.resetsAt).toBe(new Date(START.getTime() + 5 * HOUR_MS).toISOString());
    vi.setSystemTime(new Date(START.getTime() + 5 * HOUR_MS + 2_000));
    expect(await admitTenantWindow(env, 'auto', 5, 'free')).toMatchObject({ allowed: true, used: 1 });
  });

  it('a plan with more headroom gets more of the same window', async () => {
    const { env } = namespace();
    const free = PLAN_LIMITS[TenantPlan.FREE].autoRequestsPer5Hours;
    const pro = PLAN_LIMITS[TenantPlan.PRO].autoRequestsPer5Hours;
    expect(pro).toBeGreaterThan(free);
    for (let i = 0; i < free; i++) await admitTenantWindow(env, 'auto', 9, 'pro');
    expect(await admitTenantWindow(env, 'auto', 9, 'pro')).toMatchObject({ allowed: true });
  });

  it('is null (not enforced) with no counter bound, and admits without a round trip when unlimited', async () => {
    expect(await admitTenantWindow({}, 'dispatch', 1)).toBeNull();
    const spy = vi.spyOn(TENANT_WINDOWS.auto, 'limitFor').mockReturnValue(-1);
    const { env, instances } = namespace();
    expect(await admitTenantWindow(env, 'auto', 1, 'pro')).toMatchObject({ allowed: true });
    expect(instances.size).toBe(0);
    spy.mockRestore();
  });
});

describe('no storage write per request', () => {
  it('regression: a burst of admitted requests costs one storage write, not one per request', async () => {
    const { env, instanceOf } = namespace();
    for (let i = 0; i < 20; i++) await admitTenantWindow(env, 'auto', 3, 'free');
    expect(instanceOf('auto:3').storage.put).toHaveBeenCalledTimes(1);
  });

  it('regression: a refused request writes nothing at all', async () => {
    const { env, instanceOf } = namespace();
    for (let i = 0; i < TENANT_DISPATCHES_PER_WINDOW; i++) await admitTenantWindow(env, 'dispatch', 4);
    const writes = instanceOf('dispatch:4').storage.put.mock.calls.length;
    for (let i = 0; i < 5; i++) await admitTenantWindow(env, 'dispatch', 4);
    expect(instanceOf('dispatch:4').storage.put.mock.calls.length).toBe(writes);
  });

  it('regression: a 5-hour window persists on the coarse interval cap, not once per window', async () => {
    const { env, instanceOf } = namespace();
    await admitTenantWindow(env, 'auto', 6, 'free');
    expect(instanceOf('auto:6').storage.put).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(4 * MINUTE_MS);
    await admitTenantWindow(env, 'auto', 6, 'free');
    expect(instanceOf('auto:6').storage.put).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2 * MINUTE_MS); // past the 5-minute cap, far inside the 5-hour window
    await admitTenantWindow(env, 'auto', 6, 'free');
    expect(instanceOf('auto:6').storage.put).toHaveBeenCalledTimes(2);
  });
});

describe('tenantWindowAutoPort (the AutoWindowPort the worker binds)', () => {
  it('admits with usage and the plan ceiling, and carries resetsAt only on a refusal', async () => {
    const { env } = namespace();
    const limit = PLAN_LIMITS[TenantPlan.FREE].autoRequestsPer5Hours;
    const first = await tenantWindowAutoPort.admit(env as never, 11, 'free');
    expect(first).toEqual({ allowed: true, used: 1, limit });
    for (let i = 1; i < limit; i++) await tenantWindowAutoPort.admit(env as never, 11, 'free');
    const refused = await tenantWindowAutoPort.admit(env as never, 11, 'free');
    expect(refused).toMatchObject({ allowed: false, used: limit, limit, resetsAt: new Date(START.getTime() + 5 * HOUR_MS).toISOString() });
  });

  it('is open when no counter is bound', async () => {
    expect(await tenantWindowAutoPort.admit({} as never, 1, 'free')).toEqual({ allowed: true, used: 0, limit: 0 });
  });
});
