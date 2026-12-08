import { describe, expect, it } from 'vitest';
import { nonZeroIdParam, positiveFiniteIdParam } from './adminRouteIdParam';

describe('positiveFiniteIdParam', () => {
  it('reads a positive number', () => {
    expect(positiveFiniteIdParam('7')).toBe(7);
  });

  it('regression: a fraction is accepted (it is a 404 lookup, not a 400), as the original route did', () => {
    expect(positiveFiniteIdParam('1.5')).toBe(1.5);
  });

  it('rejects zero, negatives, junk and a missing value', () => {
    for (const raw of ['0', '-3', 'abc', 'Infinity', undefined]) {
      expect(positiveFiniteIdParam(raw)).toBeNull();
    }
  });
});

describe('nonZeroIdParam', () => {
  it('reads a non-zero number', () => {
    expect(nonZeroIdParam('12')).toBe(12);
  });

  it('regression: a negative id passes through to the 404 lookup, as the original route did', () => {
    expect(nonZeroIdParam('-4')).toBe(-4);
  });

  it('rejects zero, junk, empty and a missing value', () => {
    for (const raw of ['0', 'abc', '', undefined]) {
      expect(nonZeroIdParam(raw)).toBeNull();
    }
  });
});
