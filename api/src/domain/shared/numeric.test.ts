import { describe, expect, it } from 'vitest';
import { numOrNull } from './numeric';

describe('numOrNull', () => {
  it('parses numbers and numeric strings', () => {
    expect(numOrNull(12.5)).toBe(12.5);
    expect(numOrNull('1200.50')).toBe(1200.5);
    expect(numOrNull(0)).toBe(0);
    expect(numOrNull('0')).toBe(0);
  });

  it('regression: undeclared and non-finite values are null, never 0', () => {
    expect(numOrNull(null)).toBeNull();
    expect(numOrNull(undefined)).toBeNull();
    expect(numOrNull('')).toBeNull();
    expect(numOrNull('abc')).toBeNull();
    expect(numOrNull(Infinity)).toBeNull();
    expect(numOrNull(NaN)).toBeNull();
  });
});
