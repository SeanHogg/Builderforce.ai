/** THE byte-count formatter: the default rule, the two options, and every size that is not a real one. */
import { describe, expect, it } from 'vitest';
import { formatBytes } from './index';

describe('formatBytes — default rule', () => {
  it('keeps whole bytes below a kilobyte and one decimal from KB on', () => {
    expect(formatBytes(812)).toBe('812 B');
    expect(formatBytes(12_698)).toBe('12.4 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
    expect(formatBytes(2 * 1024 ** 3)).toBe('2.0 GB');
  });

  it('rounds a fractional byte count to a whole byte', () => {
    expect(formatBytes(511.6)).toBe('512 B');
  });

  it('reaches terabytes and stops there', () => {
    expect(formatBytes(1.5 * 1024 ** 4)).toBe('1.5 TB');
    expect(formatBytes(2048 * 1024 ** 4)).toBe('2048.0 TB');
  });

  it('reads every size that is not a positive finite number as zero', () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) expect(formatBytes(bad)).toBe('0 B');
  });
});

describe('formatBytes — options', () => {
  it('shows nothing smaller than minUnit', () => {
    expect(formatBytes(0, { minUnit: 'KB' })).toBe('0.0 KB');
    expect(formatBytes(300, { minUnit: 'KB', decimalsFrom: 'GB' })).toBe('0 KB');
    expect(formatBytes(-1, { minUnit: 'KB', decimalsFrom: 'GB' })).toBe('0 KB');
  });

  it('keeps every unit below decimalsFrom whole', () => {
    const ramDisk = { minUnit: 'KB', decimalsFrom: 'GB' } as const;
    expect(formatBytes(512 * 1024, ramDisk)).toBe('512 KB');
    expect(formatBytes(900 * 1024 ** 2, ramDisk)).toBe('900 MB');
    expect(formatBytes(1024 ** 3, ramDisk)).toBe('1.0 GB');
    expect(formatBytes(15 * 1024 ** 3, ramDisk)).toBe('15.0 GB');
  });
});
