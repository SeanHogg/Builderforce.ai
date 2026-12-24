import { describe, expect, it } from 'vitest';
import { isSha256Hex } from './digest';
import { expectedArtifactDigest, lfsSha256OfEtag } from './digestStream';

describe('isSha256Hex', () => {
  it('accepts exactly 64 lowercase hex characters', () => {
    expect(isSha256Hex('a'.repeat(64))).toBe(true);
    expect(isSha256Hex('0123456789abcdef'.repeat(4))).toBe(true);
  });

  it('refuses uppercase, the wrong length, non-hex and non-strings', () => {
    expect(isSha256Hex('A'.repeat(64))).toBe(false);
    expect(isSha256Hex('a'.repeat(63))).toBe(false);
    expect(isSha256Hex('a'.repeat(65))).toBe(false);
    expect(isSha256Hex('g'.repeat(64))).toBe(false);
    expect(isSha256Hex(undefined)).toBe(false);
    expect(isSha256Hex(64)).toBe(false);
  });

  it('regression: the digest readers apply the same rule (lowercased first, as before)', () => {
    expect(lfsSha256OfEtag(`"${'B'.repeat(64)}"`)).toBe('b'.repeat(64));
    expect(lfsSha256OfEtag('a'.repeat(40))).toBeUndefined();
    expect(expectedArtifactDigest({ path: 'm', bytes: 1, sha256: 'C'.repeat(64) }).sha256).toBe('c'.repeat(64));
    expect(() => expectedArtifactDigest({ path: 'm', bytes: 1, sha256: 'c'.repeat(63) })).toThrow();
  });
});
