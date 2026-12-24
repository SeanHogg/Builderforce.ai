import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ARTIFACT_DIGEST_PART_BYTES, compositePartDigest, fileDigest, fileDigestAlg, verifyArtifactFile, type Sha256 } from './digest';

const sha256: Sha256 = async (bytes) => new Uint8Array(createHash('sha256').update(bytes).digest());
const enc = (s: string) => new TextEncoder().encode(s);

/** sha256("a"), sha256("b"), and sha256(raw(sha256 "a") ‖ raw(sha256 "b")). */
const SHA_A = 'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb';
const SHA_B = '3e23e8160039594a33894f6564e1b1348bbd7a0088d42c4acb73eeaed59c009d';
const COMPOSITE_AB = 'e5a01fee14e0ed5c48714f22180f25ad8365b53f9779f79dc4a3d7e93963f94a';
const COMPOSITE_A = 'bf5d3affb73efd2ec6c36ad3112dd933efed63c4e1cbffcfa88e2759c144f2d8';

describe('compositePartDigest (sha256-parts-32MiB)', () => {
  it('matches the known vector: sha256 over the ordered raw part digests', async () => {
    expect(await compositePartDigest([SHA_A, SHA_B], sha256)).toBe(COMPOSITE_AB);
    expect(await compositePartDigest([SHA_A], sha256)).toBe(COMPOSITE_A);
  });

  it('is order-sensitive and case-insensitive on input', async () => {
    expect(await compositePartDigest([SHA_B, SHA_A], sha256)).not.toBe(COMPOSITE_AB);
    expect(await compositePartDigest([SHA_A.toUpperCase(), SHA_B], sha256)).toBe(COMPOSITE_AB);
  });

  it('refuses an empty list or a malformed digest', async () => {
    await expect(compositePartDigest([], sha256)).rejects.toThrow(/at least one part/);
    await expect(compositePartDigest(['abc'], sha256)).rejects.toThrow(/64 hex/);
  });
});

describe('fileDigest / verifyArtifactFile', () => {
  it('sha256 is the plain digest; absent digestAlg reads as sha256', async () => {
    expect(await fileDigest(enc('a'), 'sha256', sha256)).toBe(SHA_A);
    expect(fileDigestAlg({})).toBe('sha256');
    expect(await verifyArtifactFile({ sha256: SHA_A, bytes: 1 }, enc('a'), sha256)).toBe(true);
  });

  it('a file shorter than one part has the composite of its single part digest', async () => {
    expect(await fileDigest(enc('a'), 'sha256-parts-32MiB', sha256)).toBe(COMPOSITE_A);
    expect(await verifyArtifactFile({ sha256: COMPOSITE_A, bytes: 1, digestAlg: 'sha256-parts-32MiB' }, enc('a'), sha256)).toBe(true);
    expect(await verifyArtifactFile({ sha256: SHA_A, bytes: 1, digestAlg: 'sha256-parts-32MiB' }, enc('a'), sha256)).toBe(false);
  });

  it('splits at the fixed part size (the last part may be short)', async () => {
    const bytes = new Uint8Array(ARTIFACT_DIGEST_PART_BYTES + 3).fill(7);
    const parts = [
      createHash('sha256').update(bytes.subarray(0, ARTIFACT_DIGEST_PART_BYTES)).digest('hex'),
      createHash('sha256').update(bytes.subarray(ARTIFACT_DIGEST_PART_BYTES)).digest('hex'),
    ];
    expect(await fileDigest(bytes, 'sha256-parts-32MiB', sha256)).toBe(await compositePartDigest(parts, sha256));
  });

  it('a size mismatch never verifies', async () => {
    expect(await verifyArtifactFile({ sha256: SHA_A, bytes: 2 }, enc('a'), sha256)).toBe(false);
  });

  it('regression: an unknown digestAlg never verifies, never falls back to sha256-parts-32MiB', async () => {
    const md5 = { sha256: COMPOSITE_A, bytes: 1, digestAlg: 'md5' } as unknown as Parameters<typeof verifyArtifactFile>[0];
    expect(await verifyArtifactFile(md5, enc('a'), sha256)).toBe(false);
    await expect(fileDigest(enc('a'), 'md5' as never, sha256)).rejects.toThrow(/unknown digest algorithm md5/);
  });
});
