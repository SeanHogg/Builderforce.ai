/**
 * DEFER-G030: premium (any-paid-OpenRouter) selection reads the same entitlement override
 * as `/v1/models` (`entitledPremiumOverride`), so an unmetered caller — the plan usage-limit
 * exemption, not a superadmin — is not asked for a validated card.
 */
import { describe, expect, it } from 'vitest';
import { gatePremiumSelection } from './chatCompletionGates';
import type { ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import type { TenantAccess } from './access';

const ctx = {
  req: { query: () => undefined },
  json: (body: unknown, status: number) => new Response(JSON.stringify(body), { status }),
} as never;
const NO_BYO: ReadonlySet<string> = new Set();
/** A paid OpenRouter model outside the Free pool: a premium selection on Free. */
const PREMIUM_PIN = 'openai/gpt-4o-mini';

function access(over: Partial<TenantAccess>): TenantAccess {
  return {
    tenantId: 1, userId: 'u1', effectivePlan: 'free', premiumOverride: false,
    isSuperadmin: false, limitsExempt: false, tenantUsageOverride: null, cardValidated: false,
    ...over,
  } as TenantAccess;
}

const body = () => ({ model: PREMIUM_PIN, messages: [{ role: 'user', content: 'hi' }] }) as ChatCompletionRequest;

describe('gatePremiumSelection — unmetered callers', () => {
  it('regression: admits an exempt non-superadmin on Free with no validated card', async () => {
    expect(await gatePremiumSelection(ctx, access({ limitsExempt: true }), body(), NO_BYO))
      .toEqual({ premiumSelected: true, pinnedModel: PREMIUM_PIN });
  });

  it('regression: an unlimited-usage override is admitted the same way', async () => {
    expect(await gatePremiumSelection(ctx, access({ tenantUsageOverride: -1 }), body(), NO_BYO))
      .toEqual({ premiumSelected: true, pinnedModel: PREMIUM_PIN });
  });

  it('regression: a metered Free caller without a card is still refused 402 premium_model_not_allowed', async () => {
    const out = await gatePremiumSelection(ctx, access({}), body(), NO_BYO);
    expect('blocked' in out).toBe(true);
    const blocked = (out as { blocked: Response }).blocked;
    expect(blocked.status).toBe(402);
    expect(await blocked.json()).toMatchObject({ code: 'premium_model_not_allowed', reason: 'card_required' });
  });
});
