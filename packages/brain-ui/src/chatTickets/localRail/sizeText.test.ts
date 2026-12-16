import { describe, expect, it } from 'vitest';
import { sizeText } from './components';
import { DEFAULT_LOCAL_RAIL_LABELS as L } from './labels';

describe('regression: one byte format everywhere (2026-12-16) — the rail queue size', () => {
  it('reads by the shared byte rule with the host unit words', () => {
    expect(sizeText(312, L)).toBe('312 B');
    expect(sizeText(2048, L)).toBe('2.0 KB');
    expect(sizeText(3 * 1024 * 1024, L)).toBe('3.0 MB');
    expect(sizeText(2 * 1024 ** 3, L)).toBe('2.0 GB');
    expect(sizeText(1024 ** 4, L)).toBe('1.0 TB');
  });

  it('uses the host words for the unit', () => {
    expect(sizeText(2048, { ...L, sizeKilobytes: '{n} Ko' })).toBe('2.0 Ko');
  });
});
