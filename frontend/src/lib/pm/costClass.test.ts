import { describe, expect, it } from 'vitest';
import { formatUsd } from './costClass';

describe('formatUsd (cost badges)', () => {
  it('regression: keeps the magnitude-dependent precision after moving onto the shared money formatter', () => {
    expect(formatUsd(0)).toBe('$0');
    expect(formatUsd(Number.NaN)).toBe('$0');
    expect(formatUsd(0.5)).toBe('$0.50');
    expect(formatUsd(12.34)).toBe('$12.3');
    expect(formatUsd(456.7)).toBe('$457');
  });

  it('regression: abbreviates thousands and millions with the shared compact notation', () => {
    expect(formatUsd(1234)).toBe('$1.2K');
    expect(formatUsd(3_400_000)).toBe('$3.40M');
  });
});
