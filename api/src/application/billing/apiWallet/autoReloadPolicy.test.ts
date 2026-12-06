import { describe, expect, it } from 'vitest';
import { AutoReloadRuleError, decideReload, validateAutoReloadRule } from './autoReloadPolicy';
import { API_MIN_TOP_UP_CENTS } from '../../pricing/apiPriceCard';

const rule = { enabled: true, thresholdCents: 500, reloadCents: 2_000, monthlyCeilingCents: 6_000 };
const state = (over: Partial<Parameters<typeof decideReload>[0]> = {}) => ({
  rule, hasSavedCard: true, balanceCents: 100, reloadedThisMonthCents: 0, ...over,
});

describe('decideReload', () => {
  it('reloads the owner amount when the balance is below the threshold', () => {
    expect(decideReload(state())).toEqual({ reload: true, amountCents: 2_000 });
  });

  it('does nothing when off, without a card, or at/above the threshold', () => {
    expect(decideReload(state({ rule: { ...rule, enabled: false } }))).toEqual({ reload: false, reason: 'off' });
    expect(decideReload(state({ hasSavedCard: false }))).toEqual({ reload: false, reason: 'no_card' });
    expect(decideReload(state({ balanceCents: 500 }))).toEqual({ reload: false, reason: 'above_threshold' });
  });

  it('regression: a reload that would cross the monthly ceiling does not happen at all', () => {
    expect(decideReload(state({ reloadedThisMonthCents: 4_000 }))).toEqual({ reload: true, amountCents: 2_000 });
    expect(decideReload(state({ reloadedThisMonthCents: 4_001 }))).toEqual({ reload: false, reason: 'ceiling' });
  });

  it('reloads a wallet driven negative by a refund', () => {
    expect(decideReload(state({ balanceCents: -300 }))).toEqual({ reload: true, amountCents: 2_000 });
  });
});

describe('validateAutoReloadRule', () => {
  it('accepts a complete rule and a disabled partial one', () => {
    expect(validateAutoReloadRule(rule)).toEqual(rule);
    expect(validateAutoReloadRule({ enabled: false, thresholdCents: null, reloadCents: null, monthlyCeilingCents: null }).enabled).toBe(false);
  });

  it('refuses an incomplete enabled rule, a reload under the top-up minimum and a ceiling below one reload', () => {
    expect(() => validateAutoReloadRule({ ...rule, monthlyCeilingCents: null })).toThrow(AutoReloadRuleError);
    expect(() => validateAutoReloadRule({ ...rule, reloadCents: API_MIN_TOP_UP_CENTS - 1 })).toThrow(/range/);
    expect(() => validateAutoReloadRule({ ...rule, monthlyCeilingCents: 1_999 })).toThrow(/ceiling/);
  });
});
