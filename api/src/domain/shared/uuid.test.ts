import { describe, expect, it } from 'vitest';
import { isUuid } from './uuid';
import { isUuid as replayIsUuid } from '../replay/replayScope';

describe('isUuid', () => {
  it('accepts any uuid layout in either case, nothing else', () => {
    expect(isUuid('7d1f0c1e-3b2a-4c5d-9e8f-0123456789ab')).toBe(true);
    expect(isUuid('7D1F0C1E-3B2A-4C5D-9E8F-0123456789AB')).toBe(true);
    expect(isUuid('art-1')).toBe(false);
    expect(isUuid('7d1f0c1e3b2a4c5d9e8f0123456789ab')).toBe(false);
    expect(isUuid(42)).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });

  it('regression: the Insights scope reads the same shared check', () => {
    expect(replayIsUuid).toBe(isUuid);
  });
});
