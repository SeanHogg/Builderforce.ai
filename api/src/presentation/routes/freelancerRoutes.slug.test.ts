import { describe, expect, it } from 'vitest';
import { isValidSlug, normalizeSlug } from './freelancerRoutes';

describe('freelancer slug normalisation', () => {
  it('lower-cases and hyphen-joins', () => {
    expect(normalizeSlug('Jane Doe')).toBe('jane-doe');
  });

  it('regression: a slug cut at the length cap no longer ends in a hyphen', () => {
    // 39 letters + space + 'b': the cut lands on the hyphen, which must be trimmed.
    const norm = normalizeSlug('a'.repeat(39) + ' b');
    expect(norm).toBe('a'.repeat(39));
    expect(norm.endsWith('-')).toBe(false);
    expect(isValidSlug(norm)).toBe(true);
  });

  it('still refuses reserved and too-short slugs', () => {
    expect(isValidSlug('admin')).toBe(false);
    expect(isValidSlug('ab')).toBe(false);
  });
});
