import { describe, expect, it } from 'vitest';
import { TokenLimitOverrideBody } from './adminRoutes.schemas';

describe('TokenLimitOverrideBody', () => {
  it('regression: the usage override travels as tenantUsageOverride, not the old tokenDailyLimitOverride', () => {
    expect(TokenLimitOverrideBody.parse({ tenantUsageOverride: -1 })).toEqual({ tenantUsageOverride: -1 });
    expect(TokenLimitOverrideBody.parse({ tenantUsageOverride: null })).toEqual({ tenantUsageOverride: null });
    expect(TokenLimitOverrideBody.parse({ tokenDailyLimitOverride: 5 })).toEqual({});
  });
});
