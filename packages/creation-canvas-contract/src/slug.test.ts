import { describe, expect, it } from 'vitest';
import { slugify } from './slug.js';

describe('slugify as the former per-package copies used it', () => {
  it('regression: maxLength 40 matches the freelancer alias / git branch rule', () => {
    expect(slugify('  Fix: Login Bug!! ', { maxLength: 40 })).toBe('fix-login-bug');
    const long = slugify('a'.repeat(39) + ' bcd', { maxLength: 40 });
    expect(long).toBe('a'.repeat(39));
    expect(slugify('x'.repeat(60), { maxLength: 40 })).toHaveLength(40);
  });

  it('regression: maxLength 64 matches the learned-fact key rule', () => {
    expect(slugify('Map Token', { maxLength: 64 })).toBe('map-token');
    expect(slugify('word '.repeat(30), { maxLength: 64 }).length).toBeLessThanOrEqual(64);
  });

  it('regression: a trailing separator left by the cap is stripped', () => {
    expect(slugify('abcd-efgh', { maxLength: 5 })).toBe('abcd');
  });

  it('returns an empty string for input with no word characters', () => {
    expect(slugify('!!!', { maxLength: 40 })).toBe('');
  });
});
