/** formatBytes' `maxUnit` option: nothing larger than it is shown, and leaving it out changes nothing. */
import { describe, expect, it } from 'vitest';
import { formatBytes } from './index';

describe('formatBytes — maxUnit', () => {
  it('keeps a size past maxUnit in maxUnit', () => {
    expect(formatBytes(3 * 1024 * 1024, { maxUnit: 'KB' })).toBe('3072.0 KB');
    expect(formatBytes(2 * 1024 ** 3, { maxUnit: 'MB' })).toBe('2048.0 MB');
  });

  it('changes nothing below maxUnit', () => {
    expect(formatBytes(812, { maxUnit: 'KB' })).toBe('812 B');
    expect(formatBytes(12_698, { maxUnit: 'KB' })).toBe('12.4 KB');
    expect(formatBytes(0, { maxUnit: 'KB' })).toBe('0 B');
  });

  it('defaults to TB, the default rule unchanged', () => {
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
    expect(formatBytes(2048 * 1024 ** 4)).toBe('2048.0 TB');
  });
});
