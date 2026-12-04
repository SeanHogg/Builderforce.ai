import { describe, expect, it } from 'vitest';
import { trimmedText } from './trimmedText';

describe('trimmedText', () => {
  it('trims and caps', () => {
    expect(trimmedText('  hello world  ', 5)).toBe('hello');
    expect(trimmedText('  ok ', 10)).toBe('ok');
  });
  it('is null for blanks and non-strings', () => {
    expect(trimmedText('   ', 5)).toBeNull();
    expect(trimmedText(null, 5)).toBeNull();
    expect(trimmedText(42, 5)).toBeNull();
  });
});
