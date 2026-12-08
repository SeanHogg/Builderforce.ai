import { describe, expect, it } from 'vitest';
import { EMPTY_VALUE, formatCompact, formatMoney, formatterFor, numberFormatFor } from './format';

describe('formatCompact / Formatter.compact', () => {
  it('abbreviates thousands and millions with at most one fraction digit', () => {
    expect(formatCompact(999, 'en')).toBe('999');
    expect(formatCompact(1000, 'en')).toBe('1K');
    expect(formatCompact(1500, 'en')).toBe('1.5K');
    expect(formatCompact(2_400_000, 'en')).toBe('2.4M');
  });

  it('renders the empty value for null, undefined and non-finite input', () => {
    expect(formatCompact(null, 'en')).toBe(EMPTY_VALUE);
    expect(formatCompact(undefined, 'en')).toBe(EMPTY_VALUE);
    expect(formatCompact(Number.NaN, 'en')).toBe(EMPTY_VALUE);
  });

  it('is exposed on the locale-bound formatter and agrees with the standalone helper', () => {
    expect(formatterFor('en').compact(1500)).toBe(formatCompact(1500, 'en'));
    expect(formatterFor('de').compact(1500)).toBe(formatCompact(1500, 'de'));
  });
});

describe('numberFormatFor', () => {
  it('returns the same cached instance for the same locale and options', () => {
    expect(numberFormatFor('en', { style: 'percent' })).toBe(numberFormatFor('en', { style: 'percent' }));
  });

  it('formats with the requested locale', () => {
    expect(numberFormatFor('en').format(1234.5)).toBe('1,234.5');
  });
});

describe('Formatter.money', () => {
  it('drops a trailing .00 on whole amounts and keeps cents otherwise', () => {
    const fmt = formatterFor('en');
    expect(fmt.money(20)).toBe('$20');
    expect(fmt.money(1.99)).toBe('$1.99');
  });
});

describe('formatMoney', () => {
  it('formats major units in the named locale and currency', () => {
    expect(formatMoney(1234.5, 'USD', 'en')).toBe('$1,234.50');
    expect(formatMoney(1234.5, 'EUR', 'de')).toContain('1.234,50');
  });

  it('honours fraction-digit overrides', () => {
    expect(formatMoney(0, 'USD', 'en', { maximumFractionDigits: 0 })).toBe('$0');
    expect(formatMoney(0.0012, 'USD', 'en', { minimumFractionDigits: 4, maximumFractionDigits: 4 })).toBe('$0.0012');
  });

  it('renders the empty value, never a fabricated zero, for absent input', () => {
    expect(formatMoney(null)).toBe(EMPTY_VALUE);
    expect(formatMoney(Number.POSITIVE_INFINITY)).toBe(EMPTY_VALUE);
  });

  it('is what Formatter.currency and Formatter.money delegate to', () => {
    const fmt = formatterFor('en');
    expect(fmt.currency(12.5, 'USD')).toBe(formatMoney(12.5, 'USD', 'en'));
    expect(fmt.money(12.5, 'USD')).toBe('$12.50');
  });
});
