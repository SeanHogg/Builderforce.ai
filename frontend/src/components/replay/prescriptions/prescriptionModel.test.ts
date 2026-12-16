import { describe, expect, it } from 'vitest';
import { findingParams } from './prescriptionModel';

describe('findingParams', () => {
  it('regression: a legacy {kb, maxKb} row renders with {size, maxSize} (one byte format, 2026-12-16)', () => {
    expect(findingParams({ params: { kb: 879, maxKb: 300 } })).toEqual({
      kb: 879,
      maxKb: 300,
      size: '879.0 KB',
      maxSize: '300.0 KB',
    });
  });

  it('keeps size and maxSize when the row already has them', () => {
    const params = { size: '878.9 KB', maxSize: '300.0 KB', kb: 1 };
    expect(findingParams({ params })).toEqual(params);
  });

  it('leaves rows without sizes as they are, and does not mutate the input', () => {
    const params = { route: '/pricing' };
    const out = findingParams({ params });
    expect(out).toEqual({ route: '/pricing' });
    expect(out).not.toBe(params);
  });
});
