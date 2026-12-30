import { describe, it, expect, vi } from 'vitest';
import { DrizzleQueryError } from 'drizzle-orm';
import { ServiceUnavailableError } from '../../domain/shared/errors';
import { DATABASE_UNAVAILABLE_CODE } from '../../infrastructure/database/neonAvailability';
import { getTenantTokenAvailability, checkTenantTokenGate, resolveTenantTokenLimits } from './tenantTokenAvailability';
import { tenantHasLimitsExemptMember } from './usageLimitsExemption';
import type { Db } from '../../infrastructure/database/connection';

/**
 * Minimal fake drizzle query builder: each terminal chain resolves to the next
 * queued result. For a CAPPED tenant getTenantTokenAvailability issues the tenant
 * row, an optional acting-user superadmin lookup, a tenant-superadmin-member lookup
 * (empty = none), then the usage scan — so we queue results in that order. An
 * already-unlimited tenant stops after the tenant row.
 */
function fakeDb(results: unknown[][]): Db {
  let i = 0;
  const makeChain = (): Record<string, unknown> => {
    const chain: Record<string, unknown> = {};
    for (const m of ['from', 'where', 'limit', 'innerJoin', 'groupBy', 'orderBy']) {
      chain[m] = () => chain;
    }
    // Thenable: awaiting the chain yields the next queued result set.
    chain.then = (resolve: (v: unknown) => unknown) => resolve(results[i++] ?? []);
    return chain;
  };
  return { select: () => makeChain() } as unknown as Db;
}

const activePro = {
  plan: 'pro', billingStatus: 'active', trialEndsAt: null, tenantUsageOverride: null,
};

describe('getTenantTokenAvailability', () => {
  it('unlimited override short-circuits with no usage scan', async () => {
    const db = fakeDb([[{ ...activePro, tenantUsageOverride: -1 }]]);
    const a = await getTenantTokenAvailability(db, 1);
    expect(a.hasTokens).toBe(true);
    expect(a.reason).toBeNull();
    expect(a.dailyLimit).toBe(-1);
    expect(a).not.toHaveProperty('monthlyLimit');
  });

  it('reports daily_exhausted when today usage is at/over an explicit daily grant', async () => {
    // override 1000 → daily cap 1000, monthly unlimited. Usage day 1000 >= cap.
    // Selects: tenant row, tenant-superadmin lookup (none), usage scan.
    const db = fakeDb([
      [{ ...activePro, tenantUsageOverride: 1000 }],
      [],
      [{ day: 1000, month: 1000 }],
    ]);
    const a = await getTenantTokenAvailability(db, 1);
    expect(a.hasTokens).toBe(false);
    expect(a.reason).toBe('daily_exhausted');
  });

  it('has tokens when usage is under the cap', async () => {
    const db = fakeDb([
      [{ ...activePro, tenantUsageOverride: 1000 }],
      [],
      [{ day: 10, month: 10 }],
    ]);
    const a = await getTenantTokenAvailability(db, 1);
    expect(a.hasTokens).toBe(true);
    expect(a.reason).toBeNull();
  });

  it('a free (billing none) tenant resolves to the free plan copy', async () => {
    const db = fakeDb([
      [{ plan: 'pro', billingStatus: 'none', trialEndsAt: null, tenantUsageOverride: null }],
      [],
      [{ day: 0, month: 0 }],
    ]);
    const a = await getTenantTokenAvailability(db, 1);
    // billing 'none' downgrades pro→free regardless of the stored plan.
    expect(a.effectivePlan).toBe('free');
  });

  it('a superadmin acting user is unlimited even on a capped free tenant (no usage scan)', async () => {
    // Order of selects with actingUserId: tenant row, then users.isSuperadmin. The
    // superadmin short-circuit skips both the tenant-member lookup and the usage scan.
    const db = fakeDb([
      [{ plan: 'free', billingStatus: 'none', trialEndsAt: null, tenantUsageOverride: null }],
      [{ exempt: true }],
    ]);
    const a = await getTenantTokenAvailability(db, 1, { actingUserId: 'user_admin' });
    expect(a.hasTokens).toBe(true);
    expect(a.reason).toBeNull();
    expect(a.dailyLimit).toBe(-1);
  });

  it('a tenant OWNED by a superadmin is unlimited with NO acting user (the cron path)', async () => {
    // The fix: cron sweeps call with `db` only (no actingUserId). A capped free tenant
    // whose active membership includes a superadmin must still be unlimited, so the
    // manager sweep + autonomous executor never freeze a superadmin-owned account.
    // Selects: tenant row, then tenant-superadmin lookup (FOUND) → no usage scan.
    const db = fakeDb([
      [{ plan: 'free', billingStatus: 'none', trialEndsAt: null, tenantUsageOverride: null }],
      [{ isSuperadmin: true }],
    ]);
    const a = await getTenantTokenAvailability(db, 1);
    expect(a.hasTokens).toBe(true);
    expect(a.reason).toBeNull();
    expect(a.dailyLimit).toBe(-1);
  });

  it('a caller-provided superadmin principal (the gateway) is unlimited with NO user query', async () => {
    // The gateway passes actingLimitsExempt (already resolved from `access`), which also
    // covers bfk_* key-creators that have no user row. Only the tenant row is read —
    // no users.isSuperadmin query, no tenant-member lookup, no usage scan.
    const db = fakeDb([
      [{ plan: 'free', billingStatus: 'none', trialEndsAt: null, tenantUsageOverride: null }],
    ]);
    const a = await getTenantTokenAvailability(db, 1, { actingLimitsExempt: true });
    expect(a.hasTokens).toBe(true);
    expect(a.dailyLimit).toBe(-1);
  });

  it('a caller-provided non-exempt principal is RE-READ fresh, then the tenant ownership is checked', async () => {
    // actingLimitsExempt=false may come from a cached membership, so with a user id the
    // exemption is read fresh (not exempt here), then the tenant-member lookup, then usage.
    const db = fakeDb([
      [{ ...activePro, tenantUsageOverride: 1000 }],
      [{ exempt: false }],
      [],
      [{ day: 1000, month: 1000 }],
    ]);
    const a = await getTenantTokenAvailability(db, 1, { actingUserId: 'u', actingLimitsExempt: false });
    expect(a.hasTokens).toBe(false);
    expect(a.reason).toBe('daily_exhausted');
  });

  it('a non-superadmin acting user is still gated by the tenant cap', async () => {
    // Selects: tenant row, acting-user superadmin (false), tenant-superadmin (none), usage.
    const db = fakeDb([
      [{ ...activePro, tenantUsageOverride: 1000 }],
      [{ exempt: false }],
      [],
      [{ day: 1000, month: 1000 }],
    ]);
    const a = await getTenantTokenAvailability(db, 1, { actingUserId: 'user_dev' });
    expect(a.hasTokens).toBe(false);
    expect(a.reason).toBe('daily_exhausted');
  });
});

describe('the admin-set usage-limits exemption (users.usage_limits_exempt ?? is_superadmin)', () => {
  const FREE = { plan: 'free', billingStatus: 'none', trialEndsAt: null, tenantUsageOverride: null };

  it('regression: a stale cached `false` does not wall an exempt user — the fresh read lifts the Free cap', async () => {
    // The reported case: a superadmin on a Free workspace met the 402 burst wall because
    // the gateway's explicit false skipped the user read. The fresh read now answers.
    const db = fakeDb([[FREE], [{ exempt: true }], [{ day: 91_855, month: 91_855 }]]);
    const a = await getTenantTokenAvailability(db, 1, { actingUserId: 'owner', actingLimitsExempt: false });
    expect(a.hasTokens).toBe(true);
    expect(a.dailyLimit).toBe(-1);
  });

  it('an EXEMPT ordinary user is unlimited on a capped tenant', async () => {
    const db = fakeDb([[FREE], [{ exempt: true }]]);
    const a = await getTenantTokenAvailability(db, 1, { actingUserId: 'friend' });
    expect(a.hasTokens).toBe(true);
  });

  it('an ENFORCED superadmin is held to the Free cap (the resolver sees exempt=false)', async () => {
    const db = fakeDb([[FREE], [{ exempt: false }], [], [{ day: 91_855, month: 91_855 }]]);
    const block = await checkTenantTokenGate(db, 1, { actingUserId: 'owner', actingLimitsExempt: false });
    expect(block).toMatchObject({ code: 'daily_token_limit_reached', plan: 'free', limit: 10_000, used: 91_855 });
  });
});

describe('checkTenantTokenGate', () => {
  it('returns null (proceed) when the tenant has budget', async () => {
    const db = fakeDb([
      [{ ...activePro, tenantUsageOverride: 1000 }],
      [],
      [{ day: 10, month: 10 }],
    ]);
    expect(await checkTenantTokenGate(db, 1)).toBeNull();
  });

  it('regression: refusals are 402 not 429 — a hit daily cap is refusal DATA (daily_token_limit_reached), with no prose or upgrade string', async () => {
    const db = fakeDb([
      [{ ...activePro, tenantUsageOverride: 1000 }],
      [],
      [{ day: 1000, month: 1000 }],
    ]);
    const block = await checkTenantTokenGate(db, 1);
    expect(block).toMatchObject({ code: 'daily_token_limit_reached', plan: 'pro', unit: 'tokens', used: 1000, limit: 1000 });
    expect(block).toHaveProperty('resetsAt');
    expect(JSON.stringify(block)).not.toMatch(/Upgrade to/);
  });

  it('fails OPEN (returns null) when the availability lookup throws', async () => {
    const throwingDb = { select: () => { throw new Error('db down'); } } as unknown as Db;
    expect(await checkTenantTokenGate(throwingDb, 1)).toBeNull();
  });
});

describe('resolveTenantTokenLimits (the limit the dashboard + cost forecast DISPLAY)', () => {
  it('applies the per-tenant daily override instead of the plan default', async () => {
    // Pro plan default is 1M/day; the override (2500) is what the gate enforces.
    const db = fakeDb([[{ ...activePro, tenantUsageOverride: 2500 }], []]);
    const l = await resolveTenantTokenLimits(db, 1);
    expect(l.dailyLimit).toBe(2500);
    expect(l).not.toHaveProperty('monthlyLimit');
    expect(l.effectivePlan).toBe('pro');
  });

  it('falls back to the plan default when no override is set', async () => {
    const db = fakeDb([[{ plan: 'free', billingStatus: 'none', trialEndsAt: null, tenantUsageOverride: null }], []]);
    const l = await resolveTenantTokenLimits(db, 1);
    expect(l.dailyLimit).toBe(10_000);
  });

  it('a superadmin acting user reads unlimited (-1), matching the gate', async () => {
    const db = fakeDb([
      [{ plan: 'free', billingStatus: 'none', trialEndsAt: null, tenantUsageOverride: null }],
      [{ exempt: true }],
    ]);
    const l = await resolveTenantTokenLimits(db, 1, { actingUserId: 'u1' });
    expect(l.dailyLimit).toBe(-1);
  });

  it('issues no usage scan (limits only)', async () => {
    // Only the tenant row + tenant-superadmin lookup are queued; a usage scan would
    // consume a third result set, which the gate (not this) performs.
    const db = fakeDb([[{ ...activePro, tenantUsageOverride: 1000 }], [], [{ day: 999999, month: 999999 }]]);
    const l = await resolveTenantTokenLimits(db, 1);
    expect(l.dailyLimit).toBe(1000);
  });
});

describe('tenantHasLimitsExemptMember', () => {
  const failingDb = (error: unknown): Db => {
    const chain: Record<string, unknown> = {};
    for (const m of ['from', 'where', 'limit', 'innerJoin']) chain[m] = () => chain;
    chain.then = (_resolve: unknown, reject: (e: unknown) => unknown) => reject(error);
    return { select: () => chain } as unknown as Db;
  };

  it('a database outage answers false and files NO error report (the sink is that database)', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const outage = new DrizzleQueryError('select', [], new ServiceUnavailableError('down', { code: DATABASE_UNAVAILABLE_CODE }));
      await expect(tenantHasLimitsExemptMember(failingDb(outage), 1)).resolves.toBe(false);
      expect(spy.mock.calls.some(([tag]) => tag === '[caught-error]')).toBe(false);
    } finally {
      spy.mockRestore();
    }
  });

  it('any other failure is still reported', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await expect(tenantHasLimitsExemptMember(failingDb(new Error('relation "x" does not exist')), 1)).resolves.toBe(false);
      expect(spy.mock.calls.some(([tag]) => tag === '[caught-error]')).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
