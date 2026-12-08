/**
 * `enforceTokenCaps` answers through the ONE plan-limit refusal: a spent daily burst
 * guard, a spent AgentHost cap and a spent seat cap are all HTTP 402 with data — never a
 * 429 (reserved for true rate limiting) and never prose or an upgrade string.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import type { TenantAccess } from './access';

const mocks = vi.hoisted(() => ({
  availability: vi.fn(),
  spend: vi.fn(),
  dayMonth: vi.fn(),
}));

vi.mock('../../../application/shared/dbHandle', () => ({ requestDb: () => ({}) }));
vi.mock('../../../application/llm/tenantTokenAvailability', () => ({ getTenantTokenAvailability: (...a: unknown[]) => mocks.availability(...a) }));
vi.mock('../../../application/consumption/memberSpend', () => ({
  getMemberSpendAvailability: (...a: unknown[]) => mocks.spend(...a),
  maybeEmitSpendNotification: async () => undefined,
}));
vi.mock('../../../application/llm/tokenUsage', async (orig) => ({
  ...(await orig<typeof import('../../../application/llm/tokenUsage')>()),
  getTenantDayMonthTokens: (...a: unknown[]) => mocks.dayMonth(...a),
}));

import { enforceTokenCaps } from './gatewayGuards';

const c = { env: {}, executionCtx: { waitUntil: () => undefined } } as unknown as Context<HonoEnv>;
const access = (over: Partial<TenantAccess> = {}) => ({
  tenantId: 1, userId: 'u1', effectivePlan: 'pro', isSuperadmin: false, limitsExempt: false, tenantUsageOverride: null,
  agentHostId: null, agentHostTokenDailyLimit: null, ...over,
}) as unknown as TenantAccess;
const ok = { hasTokens: true, reason: null, dailyLimit: 1_000, usageToday: 10, effectivePlan: 'pro' };
const blockedBody = async (res: { blocked: Response } | unknown) => {
  const r = (res as { blocked: Response }).blocked;
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};

beforeEach(() => {
  mocks.availability.mockReset().mockResolvedValue(ok);
  mocks.spend.mockReset().mockResolvedValue({ seatControlsEnabled: false, capMillicents: null, hasBudget: true, spentMillicents: 0 });
  mocks.dayMonth.mockReset().mockResolvedValue({ day: 5, month: 5 });
});

describe('enforceTokenCaps — refusals are 402 not 429', () => {
  it('regression: the daily burst guard refuses 402 daily_token_limit_reached with used, limit and the reset time', async () => {
    mocks.availability.mockResolvedValue({ ...ok, hasTokens: false, reason: 'daily_exhausted', usageToday: 1_200 });
    const { status, body } = await blockedBody(await enforceTokenCaps(c, access()));
    expect(status).toBe(402);
    expect(body).toMatchObject({ code: 'daily_token_limit_reached', plan: 'pro', unit: 'tokens', used: 1_200, limit: 1_000 });
    expect(typeof body.resetsAt).toBe('string');
    expect(JSON.stringify(body)).not.toMatch(/Upgrade to/);
  });

  it('regression: a spent per-AgentHost cap is 402 daily_token_limit_reached (not agent_host_token_limit_exceeded / 429)', async () => {
    mocks.availability.mockResolvedValue({ ...ok, usageToday: 600 });
    const { status, body } = await blockedBody(await enforceTokenCaps(c, access({ agentHostId: 9, agentHostTokenDailyLimit: 500 } as never)));
    expect(status).toBe(402);
    expect(body).toMatchObject({ code: 'daily_token_limit_reached', used: 600, limit: 500 });
  });

  it('an unlimited tenant with a host cap reads today\'s usage once and still enforces the host cap', async () => {
    mocks.availability.mockResolvedValue({ ...ok, dailyLimit: -1, usageToday: 0 });
    mocks.dayMonth.mockResolvedValue({ day: 700, month: 700 });
    const { status, body } = await blockedBody(await enforceTokenCaps(c, access({ agentHostId: 9, agentHostTokenDailyLimit: 500 } as never)));
    expect(status).toBe(402);
    expect(body).toMatchObject({ code: 'daily_token_limit_reached', used: 700, limit: 500 });
  });

  it('regression: a spent seat spend cap is 402 seat_spend_cap_reached in cents (not member_spend_cap_exceeded / 429)', async () => {
    mocks.spend.mockResolvedValue({ seatControlsEnabled: true, capMillicents: 500_000, hasBudget: false, spentMillicents: 520_000 });
    const { status, body } = await blockedBody(await enforceTokenCaps(c, access({ effectivePlan: 'teams' } as never)));
    expect(status).toBe(402);
    expect(body).toMatchObject({ code: 'seat_spend_cap_reached', plan: 'teams', unit: 'usd_cents', used: 520, limit: 500 });
  });

  it('regression: there is no monthly token branch — only the daily numbers come back to the headers', async () => {
    const res = await enforceTokenCaps(c, access());
    expect(res).toEqual({ usageToday: 10, planDailyLimit: 1_000 });
  });
});

describe('enforceTokenCaps — the usage-limit bypass is the EXEMPTION, not superadmin authority', () => {
  it('hands the resolver access.limitsExempt (and the user id, so a stale false is re-read)', async () => {
    await enforceTokenCaps(c, access({ isSuperadmin: true, limitsExempt: false }));
    expect(mocks.availability).toHaveBeenCalledWith(expect.anything(), 1, expect.objectContaining({ actingUserId: 'u1', actingLimitsExempt: false }), expect.anything());
    expect(mocks.spend).toHaveBeenCalledWith(expect.anything(), expect.anything(), 1, 'u1', expect.objectContaining({ actingLimitsExempt: false }));
  });

  it('an exempt (non-superadmin) caller is passed through as exempt', async () => {
    await enforceTokenCaps(c, access({ isSuperadmin: false, limitsExempt: true }));
    expect(mocks.availability).toHaveBeenCalledWith(expect.anything(), 1, expect.objectContaining({ actingLimitsExempt: true }), expect.anything());
  });

  it('an ENFORCED superadmin still meets the 402 when the resolver says the day is spent', async () => {
    mocks.availability.mockResolvedValue({ ...ok, hasTokens: false, reason: 'daily_exhausted', usageToday: 91_855, dailyLimit: 10_000, effectivePlan: 'free' });
    const { status, body } = await blockedBody(await enforceTokenCaps(c, access({ isSuperadmin: true, limitsExempt: false, effectivePlan: 'free' } as never)));
    expect(status).toBe(402);
    expect(body).toMatchObject({ code: 'daily_token_limit_reached', used: 91_855, limit: 10_000 });
  });
});
