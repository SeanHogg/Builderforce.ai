import { describe, expect, it } from 'vitest';
import { formatCredits } from './formatCredits';

describe('formatCredits', () => {
  it('groups whole credits by locale', () => {
    expect(formatCredits(1500, { locale: 'en-US' })).toBe('1,500');
    expect(formatCredits(1500, { locale: 'de-DE' })).toBe('1.500');
  });

  it('rounds a fraction to a whole credit', () => {
    expect(formatCredits(12.6, { locale: 'en-US' })).toBe('13');
  });

  it('renders an em dash for a missing value', () => {
    expect(formatCredits(null)).toBe('—');
    expect(formatCredits(undefined)).toBe('—');
    expect(formatCredits(Number.NaN)).toBe('—');
  });
});
