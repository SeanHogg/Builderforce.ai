import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rows: vi.fn() }));

vi.mock('../llm/traceUsageRows', () => ({ readTraceUsageRows: (...a: unknown[]) => h.rows(...a) }));
vi.mock('../tenant/tenantPlanSnapshot', () => ({
  loadTenantPlanRow: vi.fn().mockResolvedValue({ plan: 'pro', tenantUsageOverride: null }),
  effectivePlanOf: () => 'pro',
}));
vi.mock('../llm/tenantTokenAvailability', () => ({ tenantHasLimitsExemptMember: vi.fn().mockResolvedValue(false) }));
vi.mock('../llm/callPricing', () => ({ pricingOfCall: vi.fn() }));
vi.mock('../credits/creditLedger', () => ({ debitForUsage: vi.fn(), releaseCreditHold: vi.fn() }));

import { servedByAuto, turnCreditsByTrace } from './messageTurnCredits';

const base = { byo: false, surface: 'web', costUsdMillicents: 50_000 };

beforeEach(() => h.rows.mockReset());

describe('servedByAuto', () => {
  it('reads the stamp the gateway wrote; falls back to the model id only for an unstamped row', () => {
    expect(servedByAuto({ model: 'vendor/auto-free-tier-model', autoRouted: true })).toBe(true);
    expect(servedByAuto({ model: 'qwen/qwen3-coder:free', autoRouted: false })).toBe(false);
    expect(servedByAuto({ model: 'qwen/qwen3-coder:free', autoRouted: null })).toBe(true);
    expect(servedByAuto({ model: 'anthropic/claude-sonnet' })).toBe(false);
  });
});

describe('turnCreditsByTrace', () => {
  it('regression: a free-tier Auto model whose id lacks :free reads as Auto and costs 0 credits', async () => {
    h.rows.mockResolvedValue([{ ...base, traceId: 'llm-a', model: 'vendor/free-tier-no-suffix', autoRouted: true }]);
    const out = await turnCreditsByTrace({} as never, {} as never, 1, ['llm-a']);
    expect(out['llm-a']).toEqual({ creditsCharged: 0, auto: true });
  });
});
