/** THE byte-count formatter: the one rule, and every size that is not a real one. */
import { describe, expect, it } from 'vitest';
import { byteSize, formatBytes } from './index';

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

describe('formatBytes — one rule, no options', () => {
  // regression: one byte format everywhere (2026-12-16). The per-caller options are gone.
  it('regression: takes only the size and always applies the one rule', () => {
    expect(formatBytes.length).toBe(1);
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB'); // never 3072.0 KB
    expect(formatBytes(0)).toBe('0 B'); // never 0 KB
    expect(formatBytes(300)).toBe('300 B'); // never 0 KB
    expect(formatBytes(512 * 1024)).toBe('512.0 KB'); // never 512 KB
    expect(formatBytes(1.5 * 1024 ** 3)).toBe('1.5 GB');
  });
});

describe('byteSize — the same rule as number and unit', () => {
  it('splits the size into its value and unit', () => {
    expect(byteSize(812)).toEqual({ value: '812', unit: 'B' });
    expect(byteSize(2048)).toEqual({ value: '2.0', unit: 'KB' });
    expect(byteSize(12_698)).toEqual({ value: '12.4', unit: 'KB' });
    expect(byteSize(3 * 1024 * 1024)).toEqual({ value: '3.0', unit: 'MB' });
    expect(byteSize(1.5 * 1024 ** 3)).toEqual({ value: '1.5', unit: 'GB' });
    expect(byteSize(2 * 1024 ** 4)).toEqual({ value: '2.0', unit: 'TB' });
  });

  it('reads a size that is not a positive finite number as 0 B', () => {
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(byteSize(bad)).toEqual({ value: '0', unit: 'B' });
  });

  it('regression: formatBytes is exactly byteSize joined with a space', () => {
    for (const n of [0, 300, 2048, 12_698, 3 * 1024 * 1024, 1.5 * 1024 ** 3, 2 * 1024 ** 4]) {
      const { value, unit } = byteSize(n);
      expect(formatBytes(n)).toBe(`${value} ${unit}`);
    }
  });
});
