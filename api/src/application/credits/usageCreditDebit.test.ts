import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  debit: vi.fn(),
  release: vi.fn(),
  planRow: vi.fn(),
  superadmin: vi.fn(),
  reported: [] as Array<{ error: unknown; ctx: { operation: string } }>,
  pricing: vi.fn(),
  note: vi.fn(),
}));

vi.mock('./creditLedger', () => ({
  debitForUsage: (...a: unknown[]) => h.debit(...a),
  releaseCreditHold: (...a: unknown[]) => h.release(...a),
}));
vi.mock('./creditThresholdNotifier', () => ({ noteCreditDebit: (...a: unknown[]) => h.note(...a) }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({
  loadTenantPlanRow: (...a: unknown[]) => h.planRow(...a),
  effectivePlanOf: (row: { plan?: string } | null) => row?.plan ?? 'free',
}));
vi.mock('../llm/tenantTokenAvailability', () => ({ tenantHasLimitsExemptMember: (...a: unknown[]) => h.superadmin(...a) }));
vi.mock('../llm/callPricing', () => ({ pricingOfCall: (...a: unknown[]) => h.pricing(...a) }));
vi.mock('../observability/caughtErrorReporter', () => ({
  reportCaughtError: (error: unknown, ctx: { operation: string }) => { h.reported.push({ error, ctx }); },
}));

import { creditsChargedFor, debitUsageRow, insertedRowId, isOwnMachineSurface, settledCreditsOf } from './usageCreditDebit';

const db = {} as never;
const env = {} as never;

beforeEach(() => {
  h.debit.mockReset().mockResolvedValue({ lines: [], credits: 2, replayed: false });
  h.release.mockReset().mockResolvedValue(true);
  h.planRow.mockReset().mockResolvedValue({ plan: 'pro', tenantUsageOverride: null });
  h.superadmin.mockReset().mockResolvedValue(false);
  h.pricing.mockReset();
  h.reported.length = 0;
  h.note.mockReset().mockResolvedValue(undefined);
});

describe('insertedRowId', () => {
  it('reads the first { id } of an insert result, else null', () => {
    expect(insertedRowId([{ id: 41 }])).toBe(41);
    expect(insertedRowId([{ id: 'abc' }])).toBe('abc');
    expect(insertedRowId([])).toBeNull();
    expect(insertedRowId(undefined)).toBeNull();
    expect(insertedRowId([{ id: null }])).toBeNull();
  });
});

describe('isOwnMachineSurface', () => {
  it('is true only for on-prem and VSIX', () => {
    expect(isOwnMachineSurface('on_prem')).toBe(true);
    expect(isOwnMachineSurface('vsix')).toBe(true);
    expect(isOwnMachineSurface('web')).toBe(false);
    expect(isOwnMachineSurface(null)).toBe(false);
  });
});

describe('debitUsageRow', () => {
  it('regression: debit hook runs once per usage row and never throws — one settle call, keyed on the row id, with the hold and route', async () => {
    await debitUsageRow(db, env, 77, { tenantId: 3, surface: 'web', creditHoldId: 'hold-1', creditRoute: { freeRoute: false, unmetered: false } }, 900);
    expect(h.debit).toHaveBeenCalledTimes(1);
    expect(h.debit).toHaveBeenCalledWith(db, env, {
      usageRowId: 77, tenantId: 3, plan: 'pro', costUsdMillicents: 900, byo: false,
      ownMachine: false, freeRoute: false, holdId: 'hold-1',
    });
  });

  it('hands the settled debit to the credit-threshold notice (80% / 100% owner emails)', async () => {
    await debitUsageRow(db, env, 78, { tenantId: 3, surface: 'web', creditRoute: { freeRoute: false, unmetered: false } }, 900);
    expect(h.note).toHaveBeenCalledWith(env, db, { tenantId: 3, credits: 2, replayed: false });
  });

  it('regression: the debit hook never throws — a failed debit is reported under usageCreditDebit', async () => {
    const boom = new Error('ledger down');
    h.debit.mockRejectedValue(boom);
    await expect(debitUsageRow(db, env, 1, { tenantId: 3 }, 900)).resolves.toBeUndefined();
    expect(h.reported).toEqual([{ error: boom, ctx: expect.objectContaining({ operation: 'usageCreditDebit' }) }]);

    // A failing plan read is the same policy.
    h.planRow.mockRejectedValue(new Error('plan read failed'));
    await expect(debitUsageRow(db, env, 2, { tenantId: 3 }, 900)).resolves.toBeUndefined();
    expect(h.reported).toHaveLength(2);
  });

  it('a row that costs nothing (no cost, not BYO, no hold) is skipped before any read', async () => {
    await debitUsageRow(db, env, 1, { tenantId: 3 }, 0);
    expect(h.planRow).not.toHaveBeenCalled();
    expect(h.debit).not.toHaveBeenCalled();
  });

  it('a zero-cost row that carries a hold still settles, so the hold is released', async () => {
    await debitUsageRow(db, env, 1, { tenantId: 3, creditHoldId: 'hold-2' }, 0);
    expect(h.debit).toHaveBeenCalledWith(db, env, expect.objectContaining({ holdId: 'hold-2', costUsdMillicents: 0 }));
  });

  it('a BYO row on a Free plan is debited (the service fee), own-machine surfaces flagged', async () => {
    h.planRow.mockResolvedValue({ plan: 'free', tenantUsageOverride: null });
    await debitUsageRow(db, env, 5, { tenantId: 3, byo: true, surface: 'vsix' }, 0);
    expect(h.debit).toHaveBeenCalledWith(db, env, expect.objectContaining({ plan: 'free', byo: true, ownMachine: true }));
  });

  it('an unmetered caller is not debited and gives its hold back', async () => {
    await debitUsageRow(db, env, 9, { tenantId: 3, creditHoldId: 'hold-3', creditRoute: { freeRoute: false, unmetered: true } }, 900);
    expect(h.debit).not.toHaveBeenCalled();
    expect(h.release).toHaveBeenCalledWith(db, env, 3, 'hold-3');

    h.release.mockClear();
    h.planRow.mockResolvedValue({ plan: 'pro', tenantUsageOverride: -1 });
    await debitUsageRow(db, env, 10, { tenantId: 3, creditHoldId: 'hold-4' }, 900);
    expect(h.debit).not.toHaveBeenCalled();
    expect(h.release).toHaveBeenCalledWith(db, env, 3, 'hold-4');
  });

  it('a tenant with a superadmin member is unmetered', async () => {
    h.superadmin.mockResolvedValue(true);
    await debitUsageRow(db, env, 11, { tenantId: 3 }, 900);
    expect(h.debit).not.toHaveBeenCalled();
  });

  it('an Auto (free route) row is passed through as a free route for the ledger to charge nothing', async () => {
    await debitUsageRow(db, env, 12, { tenantId: 3, creditRoute: { freeRoute: true, unmetered: false } }, 900);
    expect(h.debit).toHaveBeenCalledWith(db, env, expect.objectContaining({ freeRoute: true }));
  });
});

describe('creditsChargedFor', () => {
  const base = { plan: 'pro' as const, byoFunded: false, freeRoute: false, ownMachine: false };

  it('is ceil(vendor cost / 300 millicents) on a paid model call', () => {
    expect(creditsChargedFor({ ...base, vendorCostMillicents: 900 })).toBe(3);
    expect(creditsChargedFor({ ...base, vendorCostMillicents: 901 })).toBe(4);
  });

  it('is 0 on the Auto route, whatever the recorded cost', () => {
    expect(creditsChargedFor({ ...base, freeRoute: true, vendorCostMillicents: 5_000 })).toBe(0);
  });

  it('is 0 for a BYO-funded call on a paid plan', () => {
    expect(creditsChargedFor({ ...base, byoFunded: true, vendorCostMillicents: 0 })).toBe(0);
  });

  it('charges a Free-plan BYO call the one-credit fee, except on the user\'s own machine', () => {
    const byo = { plan: 'free' as const, byoFunded: true, freeRoute: false, vendorCostMillicents: 0 };
    expect(creditsChargedFor({ ...byo, ownMachine: false })).toBe(1);
    expect(creditsChargedFor({ ...byo, ownMachine: true })).toBe(0);
  });
});

describe('settledCreditsOf', () => {
  const usage = { promptTokens: 1_000, completionTokens: 1_000, totalTokens: 2_000 };

  it('an unmetered caller is charged 0 without a price read', async () => {
    const n = await settledCreditsOf(env, { plan: 'pro', model: 'm', usage, byoFunded: false, surface: 'web', route: { freeRoute: false, unmetered: true } });
    expect(n).toBe(0);
    expect(h.pricing).not.toHaveBeenCalled();
  });

  it('prices the call from its own usage and applies the same rule as the debit', async () => {
    h.pricing.mockResolvedValue({ prompt: 1e-3, completion: 1e-3 }); // $2 for 2k tokens
    const n = await settledCreditsOf(env, { plan: 'pro', model: 'm', usage, byoFunded: false, surface: 'web', route: { freeRoute: false, unmetered: false } });
    expect(n).toBeGreaterThan(0);
    const auto = await settledCreditsOf(env, { plan: 'pro', model: 'm', usage, byoFunded: false, surface: 'web', route: { freeRoute: true, unmetered: false } });
    expect(auto).toBe(0);
  });

  it('a BYO-funded call is not priced (the vendor cost is the tenant\'s own)', async () => {
    const n = await settledCreditsOf(env, { plan: 'pro', model: 'm', usage, byoFunded: true, surface: 'web', route: { freeRoute: false, unmetered: false } });
    expect(n).toBe(0);
    expect(h.pricing).not.toHaveBeenCalled();
  });
});
