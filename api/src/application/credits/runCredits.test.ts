import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  rows: vi.fn(),
  planRow: vi.fn(),
  superadmin: vi.fn(),
}));

vi.mock('../llm/executionUsageRows', () => ({ readExecutionUsageRows: (...a: unknown[]) => h.rows(...a) }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({
  loadTenantPlanRow: (...a: unknown[]) => h.planRow(...a),
  effectivePlanOf: (row: { plan?: string } | null) => row?.plan ?? 'free',
}));
vi.mock('../llm/tenantTokenAvailability', () => ({ tenantHasSuperadminMember: (...a: unknown[]) => h.superadmin(...a) }));
vi.mock('../llm/callPricing', () => ({ pricingOfCall: vi.fn() }));
vi.mock('./creditLedger', () => ({ debitForUsage: vi.fn(), releaseCreditHold: vi.fn() }));

import { executionCreditsCharged } from './runCredits';
import { creditsChargedFor } from './usageCreditDebit';

const db = {} as never;
const env = {} as never;

beforeEach(() => {
  h.rows.mockReset();
  h.planRow.mockReset().mockResolvedValue({ plan: 'pro', tenantUsageOverride: null });
  h.superadmin.mockReset().mockResolvedValue(false);
});

describe('executionCreditsCharged', () => {
  it('regression: each row is charged with the debit rule one row at a time and summed per execution', async () => {
    const rows = [
      { executionId: 7, costUsdMillicents: 4_000, byo: false, surface: 'web' },
      { executionId: 7, costUsdMillicents: 9_000, byo: false, surface: 'web' },
      { executionId: 8, costUsdMillicents: 1_000, byo: false, surface: 'web' },
    ];
    h.rows.mockResolvedValue(rows);
    const perRow = (millicents: number) => creditsChargedFor({ plan: 'pro', vendorCostMillicents: millicents, byoFunded: false, freeRoute: false, ownMachine: false });
    const charged = await executionCreditsCharged(env, db, 1, [7, 8]);
    expect(charged.get(7)).toBe(perRow(4_000) + perRow(9_000));
    expect(charged.get(8)).toBe(perRow(1_000));
  });

  it('charges nothing for an own-machine row and leaves a free execution out of the map', async () => {
    // Own-machine is outside the BYO service fee (chargeFor.byoServiceFeeRule); a platform-funded row is still charged its tokens.
    h.rows.mockResolvedValue([{ executionId: 7, costUsdMillicents: 0, byo: true, surface: 'vsix' }]);
    expect((await executionCreditsCharged(env, db, 1, [7])).has(7)).toBe(false);
  });

  it('reads 0 for an unmetered tenant (the wallet never moved)', async () => {
    h.superadmin.mockResolvedValue(true);
    h.rows.mockResolvedValue([{ executionId: 7, costUsdMillicents: 50_000, byo: false, surface: 'web' }]);
    expect((await executionCreditsCharged(env, db, 1, [7])).size).toBe(0);
  });

  it('reads nothing without a worker env or any execution id', async () => {
    expect((await executionCreditsCharged(undefined, db, 1, [7])).size).toBe(0);
    expect((await executionCreditsCharged(env, db, 1, [])).size).toBe(0);
    expect(h.rows).not.toHaveBeenCalled();
  });
});
