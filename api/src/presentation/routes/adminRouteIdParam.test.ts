import { describe, expect, it } from 'vitest';
import { finiteIdParam } from './adminRouteIdParam';

describe('finiteIdParam', () => {
  it('parses numeric ids', () => {
    expect(finiteIdParam('7')).toBe(7);
    expect(finiteIdParam('0')).toBe(0);
  });
  it('returns null for non-numeric input', () => {
    expect(finiteIdParam('abc')).toBeNull();
    expect(finiteIdParam('Infinity')).toBeNull();
  });
  it('regression: matches the original Number() check, so an absent id is 0 not null', () => {
    expect(finiteIdParam(undefined)).toBeNull();
    expect(finiteIdParam('')).toBe(0);
  });
});
