import { describe, expect, it } from 'vitest';
import { formatBytes } from '@builderforce/format-bytes';

describe('formatBytes (the web formatter is the shared one)', () => {
  it('regression: a size of 10 or more in its unit keeps one decimal, as every other surface shows it', () => {
    expect(formatBytes(12_698)).toBe('12.4 KB');
    expect(formatBytes(150 * 1024 * 1024)).toBe('150.0 MB');
  });

  it('regression: whole bytes, sizes under 10 and bad sizes read exactly as before', () => {
    expect(formatBytes(900)).toBe('900 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-1)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
  });
});
