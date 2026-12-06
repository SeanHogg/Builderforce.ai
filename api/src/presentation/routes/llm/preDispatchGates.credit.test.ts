/**
 * The credit gate's place in the ONE pre-dispatch pipeline: its refusal comes right after
 * the premium gate (before the caps), and its HOLD is the last thing placed — a later
 * refusal (caps, replay) must never leak a hold.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import type { ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import type { TenantAccess } from './access';

const order: string[] = [];
const mocks = vi.hoisted(() => ({
  credit: vi.fn(),
  hold: vi.fn(),
  caps: vi.fn(),
  replay: vi.fn(),
}));

vi.mock('./chatCompletionGates', () => ({
  gateStrictPin: () => { order.push('strict'); return null; },
  gatePremiumSelection: async () => { order.push('premium'); return { premiumSelected: false, pinnedModel: 'm' }; },
  replayIdempotentRequest: async (...a: unknown[]) => { order.push('replay'); return mocks.replay(...a); },
}));
vi.mock('./gatewayGuards', () => ({
  enforceTokenCaps: async (...a: unknown[]) => { order.push('caps'); return mocks.caps(...a); },
}));
vi.mock('./creditGate', () => ({
  creditGateDeps: () => ({}),
  gateCredits: async (...a: unknown[]) => { order.push('credit'); return mocks.credit(...a); },
  holdCreditsForCall: async (...a: unknown[]) => { order.push('hold'); return mocks.hold(...a); },
}));

import { runPreDispatchGates } from './preDispatchGates';

const POLICY = { plan: 'pro', balance: 40, unmetered: false, paidModelsAllowed: true, autoOnly: false, disablePaidOverflow: false };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ctx = () => ({
  env: {},
  req: { method: 'POST', path: '/llm/v1/chat/completions', header: () => undefined },
  json: (b: unknown, s?: number) => json(b, s),
}) as unknown as Context<HonoEnv>;
const access = { tenantId: 1, effectivePlan: 'pro', premiumOverride: false, isSuperadmin: false, tenantUsageOverride: null } as unknown as TenantAccess;
const run = (key: string | null = null) =>
  runPreDispatchGates(ctx(), access, { model: 'm', messages: [] } as ChatCompletionRequest, { byoVendors: new Set(), idempotencyKey: key });

beforeEach(() => {
  order.length = 0;
  mocks.credit.mockReset().mockResolvedValue({ policy: POLICY, pinnedByoModel: false, pinnedPaidModel: false });
  mocks.hold.mockReset().mockResolvedValue({ creditHoldId: 'hold-1' });
  mocks.caps.mockReset().mockResolvedValue({ usageToday: 0 });
  mocks.replay.mockReset().mockResolvedValue(null);
});

describe('runPreDispatchGates — credit gate', () => {
  it('runs the credit gate after premium and before the caps, and the hold last', async () => {
    const res = await run('k');
    expect(order).toEqual(['strict', 'premium', 'credit', 'caps', 'replay', 'hold']);
    expect(res).toMatchObject({ creditHoldId: 'hold-1', creditPolicy: POLICY });
  });

  it('regression: a credit refusal is the 402 and stops before the caps and the hold', async () => {
    const blocked = json({ code: 'ai_credits_exhausted' }, 402);
    mocks.credit.mockResolvedValue({ blocked });
    const res = await run();
    expect(res).toEqual({ blocked });
    expect((res as { blocked: Response }).blocked.status).toBe(402);
    expect(order).toEqual(['strict', 'premium', 'credit']);
  });

  it('regression: a refusal after the credit gate (caps, replay) places no hold', async () => {
    mocks.caps.mockResolvedValue({ blocked: json({ code: 'daily_token_limit_reached' }, 402) });
    await run();
    expect(order).not.toContain('hold');

    order.length = 0;
    mocks.caps.mockResolvedValue({ usageToday: 0 });
    mocks.replay.mockResolvedValue(json({ code: 'idempotent_replay' }, 409));
    await run('k');
    expect(order).toEqual(['strict', 'premium', 'credit', 'caps', 'replay']);
  });

  it('a hold the wallet cannot cover is the 402 refusal', async () => {
    const blocked = json({ code: 'ai_credits_exhausted' }, 402);
    mocks.hold.mockResolvedValue({ blocked });
    expect(await run()).toEqual({ blocked });
  });
});
