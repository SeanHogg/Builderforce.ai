import { describe, expect, it } from 'vitest';
import { checkoutQuantity } from './coerce';
import { closedListValue } from '@builderforce/agent-tools/career';

describe('checkoutQuantity', () => {
  it('keeps an integer 1-99, numeric or numeric string', () => {
    expect(checkoutQuantity(1)).toBe(1);
    expect(checkoutQuantity(3)).toBe(3);
    expect(checkoutQuantity(99)).toBe(99);
    expect(checkoutQuantity('4')).toBe(4);
  });

  it('clamps above 99 and falls back to 1 for anything unusable', () => {
    expect(checkoutQuantity(100)).toBe(99);
    expect(checkoutQuantity(0)).toBe(1);
    expect(checkoutQuantity(-3)).toBe(1);
    expect(checkoutQuantity(1.5)).toBe(1);
    expect(checkoutQuantity('nope')).toBe(1);
    expect(checkoutQuantity(undefined)).toBe(1);
    expect(checkoutQuantity(null)).toBe(1);
  });
});

describe('closedListValue', () => {
  const level = closedListValue(['junior', 'senior'] as const);

  it('returns a member, trimmed and lower-cased', () => {
    expect(level('junior')).toBe('junior');
    expect(level('  SeNiOr ')).toBe('senior');
  });

  it('returns null for non-members and non-strings', () => {
    expect(level('lead')).toBeNull();
    expect(level('')).toBeNull();
    expect(level(undefined)).toBeNull();
    expect(level(null)).toBeNull();
    expect(level(42)).toBeNull();
  });
});
