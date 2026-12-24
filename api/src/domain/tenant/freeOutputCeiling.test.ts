import { describe, expect, it } from 'vitest';
import { TenantPlan } from '../shared/types';
import { getLimits } from './PlanLimits';
import { GUEST_CHAT_LIMITS } from './guestLimits';

describe('free output ceilings', () => {
  it('regression: the Free plan output ceiling is 8,192 tokens (Pro and Teams unchanged)', () => {
    expect(getLimits(TenantPlan.FREE).maxTokensPerRequest).toBe(8_192);
    expect(getLimits(TenantPlan.PRO).maxTokensPerRequest).toBe(16_384);
    expect(getLimits(TenantPlan.TEAMS).maxTokensPerRequest).toBe(64_000);
  });

  it('regression: a guest tool turn may write 8,192 tokens; a guest chat turn stays at 700', () => {
    expect(GUEST_CHAT_LIMITS.maxToolTokensPerRequest).toBe(8_192);
    expect(GUEST_CHAT_LIMITS.maxTokensPerRequest).toBe(700);
  });
});
