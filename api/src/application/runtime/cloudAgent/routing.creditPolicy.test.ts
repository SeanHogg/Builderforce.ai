import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  classify: vi.fn(),
  plan: vi.fn(),
  balance: vi.fn(),
  exempt: vi.fn(async (..._args: unknown[]) => false),
}));
vi.mock('../../tenant/tenantPlanSnapshot', () => ({ resolveTenantPlan: h.plan }));
vi.mock('../../../infrastructure/auth/superadminFlag', () => ({ resolveIsSuperadmin: async () => false }));
vi.mock('../../../infrastructure/auth/usageLimitsExemptFlag', () => ({ resolveUsageLimitsExemptFlag: (...args: unknown[]) => h.exempt(...args) }));
vi.mock(import('../../observability/caughtErrorReporter'), async (original) => ({
  ...await original(),
  reportCaughtError: () => undefined,
}));
vi.mock('../../credits/creditLedger', async (importActual) => ({
  ...(await importActual<typeof import('../../credits/creditLedger')>()),
  aiCreditsWallet: { balance: h.balance },
}));
vi.mock('../../../infrastructure/database/connection', async (importActual) => ({
  ...(await importActual<typeof import('../../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));

vi.mock('../../llm/classifyTask', () => ({ classifyTaskAction: h.classify }));
vi.mock(import('../../llm/routingTable'), async (original) => ({
  ...await original(), finestScopeStats: vi.fn(async () => undefined),
}));

import { resolveLearnedRoutingInputs, resolveCloudRouting, runSubmitterLimitsExempt } from './routing';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';

const env = {} as Env;
const snapshot = (over: Record<string, unknown> = {}) => ({
  effectivePlan: 'free', premiumOverride: false, cardValidated: true, tenantUsageOverride: null, ...over,
});

beforeEach(() => { h.plan.mockReset(); h.balance.mockReset(); });

describe('resolveCloudRouting — credit policy', () => {
  it('regression: a Free run is never paid-allowed, and reads no wallet', async () => {
    h.plan.mockResolvedValue(snapshot());
    expect(await resolveCloudRouting(env, 1)).toMatchObject({ effectivePlan: 'free', paidModelsAllowed: false, premiumEntitled: false });
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('a paid plan with credits keeps paid models (fallback open)', async () => {
    h.plan.mockResolvedValue(snapshot({ effectivePlan: 'pro' }));
    h.balance.mockResolvedValue(30);
    expect(await resolveCloudRouting(env, 1)).toMatchObject({ effectivePlan: 'pro', paidModelsAllowed: true });
  });

  it('regression: a paid plan at zero credits is closed', async () => {
    h.plan.mockResolvedValue(snapshot({ effectivePlan: 'pro' }));
    h.balance.mockResolvedValue(0);
    expect(await resolveCloudRouting(env, 1)).toMatchObject({ paidModelsAllowed: false, premiumEntitled: false });
  });

  it('a failed plan read degrades to Free routing, closed', async () => {
    h.plan.mockRejectedValue(new Error('plan down'));
    expect(await resolveCloudRouting(env, 1)).toMatchObject({ effectivePlan: 'free', paidModelsAllowed: false });
  });

  it('regression: admission at zero credits keeps the un-narrowed premium entitlement for later ticks', async () => {
    h.plan.mockResolvedValue(snapshot({ effectivePlan: 'pro' }));
    h.balance.mockResolvedValue(0);
    expect(await resolveCloudRouting(env, 1)).toMatchObject({ premiumEntitled: false, admittedPremiumEntitled: true, limitsExempt: false });
  });
});

describe('resolveCloudRouting — a known submitter exemption', () => {
  it('regression: a fresh run by a limits-exempt submitter is admitted exempt', async () => {
    h.plan.mockResolvedValue(snapshot({ effectivePlan: 'pro' }));
    h.balance.mockResolvedValue(0);
    h.exempt.mockClear();
    const routing = await resolveCloudRouting(env, 1, undefined, { limitsExempt: true });
    expect(routing).toMatchObject({ limitsExempt: true, paidModelsAllowed: true });
    // One read per run: the exemption the host already read is not read again, nor the wallet.
    expect(h.exempt).not.toHaveBeenCalled();
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('without a known exemption it is read from the submitter as before', async () => {
    h.plan.mockResolvedValue(snapshot());
    h.exempt.mockClear();
    await resolveCloudRouting(env, 1, 'user:u-2');
    expect(h.exempt).toHaveBeenCalledWith(env, 'u-2');
  });
});

describe('runSubmitterLimitsExempt', () => {
  it('reads the run\'s submitter and applies the exemption rule', async () => {
    h.exempt.mockResolvedValueOnce(true);
    expect(await runSubmitterLimitsExempt(env, 1, 9, { submittedBy: 'user:u-1' })).toBe(true);
    expect(h.exempt).toHaveBeenLastCalledWith(env, 'u-1');
  });

  it('a failed read decides metered', async () => {
    h.exempt.mockRejectedValueOnce(new Error('db down'));
    expect(await runSubmitterLimitsExempt(env, 1, 9, { submittedBy: 'user:u-1' })).toBe(false);
  });
});

it('regression: a ticket with a held action type is never classified again', async () => {
  const result = await resolveLearnedRoutingInputs(env, {} as Db, {
    tenantId: 1, projectId: 2, taskRow: { id: 3, title: 'Fix', description: null, actionType: 'bugfix' },
  });
  expect(result.actionType).toBe('bugfix');
  expect(h.classify).not.toHaveBeenCalled();
});
