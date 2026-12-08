import { describe, expect, it } from 'vitest';
import { formatUsdSpend } from './formatSpend';
import { formatPricePerMillion } from './modelCatalog';

describe('formatUsdSpend', () => {
  it('regression: zero, sub-cent and cent-precision spend read as before', () => {
    expect(formatUsdSpend(0)).toBe('$0');
    expect(formatUsdSpend(-1)).toBe('$0');
    expect(formatUsdSpend(0.004)).toBe('<$0.01');
    expect(formatUsdSpend(1.5)).toBe('$1.50');
  });
});

describe('formatPricePerMillion', () => {
  it('regression: precision still steps with the magnitude of the per-million price', () => {
    expect(formatPricePerMillion(0)).toBe('Free');
    expect(formatPricePerMillion(0.000000005)).toBe('$0.0050');
    expect(formatPricePerMillion(0.0000005)).toBe('$0.500');
    expect(formatPricePerMillion(0.000003)).toBe('$3.00');
  });
});
