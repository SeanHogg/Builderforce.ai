import { describe, expect, it } from 'vitest';
import { checkTopUp, dollarsToCents } from './apiTopUpAmount';

describe('dollarsToCents', () => {
  it('parses whole and decimal amounts with either separator', () => {
    expect(dollarsToCents('10')).toBe(1000);
    expect(dollarsToCents('10.5')).toBe(1050);
    expect(dollarsToCents('10,25')).toBe(1025);
    expect(dollarsToCents(' 0.07 ')).toBe(7);
  });

  it('rejects anything that is not money', () => {
    for (const input of ['', 'abc', '-5', '1.234', '1e3', '$10']) expect(dollarsToCents(input)).toBeNull();
  });
});

describe('checkTopUp', () => {
  it('accepts an amount at or above the minimum', () => {
    expect(checkTopUp('10', 1000)).toEqual({ ok: true, cents: 1000 });
    expect(checkTopUp('10.01', 1000)).toEqual({ ok: true, cents: 1001 });
  });

  it('regression: an amount one cent below the minimum is refused', () => {
    expect(checkTopUp('9.99', 1000)).toEqual({ ok: false, reason: 'below_minimum' });
  });

  it('refuses an unreadable amount', () => {
    expect(checkTopUp('ten', 1000)).toEqual({ ok: false, reason: 'invalid' });
  });
});
