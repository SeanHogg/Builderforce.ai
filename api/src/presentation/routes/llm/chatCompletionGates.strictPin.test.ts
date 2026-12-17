/**
 * DEFER-G030: the strict-pin entitlement reads the ONE unmetered rule, so a caller with
 * the plan usage-limit exemption (not a superadmin) on a Free workspace may strict-pin.
 */
import { describe, expect, it } from 'vitest';
import { gateStrictPin } from './chatCompletionGates';
import type { ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import type { TenantAccess } from './access';

const ctx = { req: { query: () => undefined } } as never;
const NO_BYO: ReadonlySet<string> = new Set();

function access(over: Partial<TenantAccess>): TenantAccess {
  return {
    tenantId: 1, userId: 'u1', effectivePlan: 'free', premiumOverride: false,
    isSuperadmin: false, limitsExempt: false, tenantUsageOverride: null,
    ...over,
  } as TenantAccess;
}

function strictBody(): ChatCompletionRequest {
  return { model: 'claude-haiku-5-5', modelStrict: true, messages: [{ role: 'user', content: 'hi' }] } as ChatCompletionRequest;
}

describe('gateStrictPin — unmetered callers', () => {
  it('regression: admits an exempt non-superadmin on Free', () => {
    const body = strictBody();
    expect(gateStrictPin(ctx, access({ limitsExempt: true }), body, NO_BYO)).toBeNull();
    expect(body.modelStrict).toBe(true);
  });

  it('regression: a non-exempt Free caller is still refused 402', async () => {
    const refusal = gateStrictPin(ctx, access({}), strictBody(), NO_BYO);
    expect(refusal).not.toBeNull();
    expect(refusal!.status).toBe(402);
    expect(await refusal!.json()).toMatchObject({ code: 'plan_feature_unavailable' });
  });
});
