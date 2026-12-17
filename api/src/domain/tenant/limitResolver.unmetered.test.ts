import { describe, expect, it } from 'vitest';
import { UNLIMITED, isUnmeteredAccess } from './limitResolver';

describe('isUnmeteredAccess — the ONE "outside the metered wallet" rule', () => {
  it('regression: the plan usage-limit exemption is unmetered (DEFER-G030)', () => {
    expect(isUnmeteredAccess({ limitsExempt: true, tenantUsageOverride: null })).toBe(true);
  });

  it('regression: an unlimited-usage override is unmetered', () => {
    expect(isUnmeteredAccess({ limitsExempt: false, tenantUsageOverride: UNLIMITED })).toBe(true);
  });

  it('regression: neither — metered, including a finite daily override', () => {
    expect(isUnmeteredAccess({ limitsExempt: false, tenantUsageOverride: null })).toBe(false);
    expect(isUnmeteredAccess({ limitsExempt: false, tenantUsageOverride: 0 })).toBe(false);
    expect(isUnmeteredAccess({ limitsExempt: false, tenantUsageOverride: 5_000 })).toBe(false);
  });

  it('both at once is still unmetered', () => {
    expect(isUnmeteredAccess({ limitsExempt: true, tenantUsageOverride: UNLIMITED })).toBe(true);
  });
});
