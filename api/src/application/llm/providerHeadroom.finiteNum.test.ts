import { describe, expect, it } from 'vitest';
import { finiteNum } from './providerHeadroom';

// `finiteNum` is now THE header-number reader for both providerHeadroom and byoCooldown
// (each kept a private copy before).

describe('finiteNum', () => {
  it('regression: finite numeric strings parse, including decimals, negatives and padding', () => {
    expect(finiteNum('5')).toBe(5);
    expect(finiteNum('0')).toBe(0);
    expect(finiteNum('1.5')).toBe(1.5);
    expect(finiteNum('-3')).toBe(-3);
    expect(finiteNum(' 7 ')).toBe(7);
    expect(finiteNum('1e3')).toBe(1000);
  });

  it('regression: NaN and non-numeric strings are null', () => {
    expect(finiteNum('NaN')).toBeNull();
    expect(finiteNum('abc')).toBeNull();
    expect(finiteNum('6m0s')).toBeNull();
    expect(finiteNum('Wed, 21 Oct 2015 07:28:00 GMT')).toBeNull();
  });

  it('regression: Infinity is null', () => {
    expect(finiteNum('Infinity')).toBeNull();
    expect(finiteNum('-Infinity')).toBeNull();
  });

  it('regression: absent, empty and blank are null, never 0', () => {
    expect(finiteNum(null)).toBeNull();
    expect(finiteNum('')).toBeNull();
    expect(finiteNum('   ')).toBeNull();
  });
});
