import { describe, expect, it } from 'vitest';
import { EMPTY_USAGE } from './proxyTypes';
import { byoProviderStamp, normalizeByoProvider } from './usageLedger';

describe('EMPTY_USAGE', () => {
  it('is the all-zero usage and cannot be mutated', () => {
    expect(EMPTY_USAGE).toEqual({ promptTokens: 0, completionTokens: 0, totalTokens: 0 });
    expect(Object.isFrozen(EMPTY_USAGE)).toBe(true);
  });
});

describe('byoProviderStamp', () => {
  it('stamps the normalized provider for a BYO-funded call', () => {
    expect(byoProviderStamp({ byoFunded: true, resolvedVendor: 'anthropic' })).toBe(normalizeByoProvider('anthropic'));
  });

  it('is null for a platform-funded call or a missing vendor', () => {
    expect(byoProviderStamp({ byoFunded: false, resolvedVendor: 'anthropic' })).toBeNull();
    expect(byoProviderStamp({ resolvedVendor: 'anthropic' })).toBeNull();
    expect(byoProviderStamp({ byoFunded: true, resolvedVendor: null })).toBeNull();
  });

  it('regression: the stamp equals the inline ternary every writer used to carry', () => {
    const result = { byoFunded: true, resolvedVendor: 'openai' };
    expect(byoProviderStamp(result)).toBe(result.byoFunded ? normalizeByoProvider(result.resolvedVendor) : null);
  });
});
