import { describe, it, expect } from 'vitest';
import { isUsageLimitsExempt } from './usageLimitsExempt';

describe('isUsageLimitsExempt', () => {
  it('defaults to the superadmin flag when no override is set', () => {
    expect(isUsageLimitsExempt({ isSuperadmin: true, usageLimitsExempt: null })).toBe(true);
    expect(isUsageLimitsExempt({ isSuperadmin: false, usageLimitsExempt: null })).toBe(false);
    expect(isUsageLimitsExempt({ isSuperadmin: true, usageLimitsExempt: undefined })).toBe(true);
  });

  it('an explicit exemption lifts limits for an ordinary user', () => {
    expect(isUsageLimitsExempt({ isSuperadmin: false, usageLimitsExempt: true })).toBe(true);
  });

  it('an explicit enforcement holds even a superadmin to the plan', () => {
    expect(isUsageLimitsExempt({ isSuperadmin: true, usageLimitsExempt: false })).toBe(false);
  });
});
