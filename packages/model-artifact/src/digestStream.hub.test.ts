import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createArtifactDigestVerifier,
  digestAlgSummary,
  expectedDownloadDigest,
  expectedHubFileDigest,
  HF_LINKED_ETAG_HEADER,
  HF_LINKED_SIZE_HEADER,
  lfsSha256OfEtag,
  verifyArtifactStream,
  type HashFactory,
} from './digestStream.js';

/**
 * A Hugging Face (`hf-file`) download's digest source: the LFS sha256 the resolve response
 * carries in `X-Linked-Etag` (as bfi's `hf.rs` verifies LFS files), else a size check
 * (`digestAlg: 'none'`) for a small non-LFS file.
 */
const newHash: HashFactory = () => {
  const h = createHash('sha256');
  return { update: (chunk: Uint8Array) => h.update(chunk), digest: () => new Uint8Array(h.digest()) };
};
const WEIGHTS = new TextEncoder().encode('WEIGHTS');
const SHA = createHash('sha256').update(WEIGHTS).digest('hex');
const SHA1 = 'a'.repeat(40);

const headersOf = (map: Record<string, string>) => new Headers(map);
const streamOf = (bytes: Uint8Array) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });

describe('lfsSha256OfEtag', () => {
  it('strips the weak W/ prefix, the quotes and a sha256: prefix, and lowercases', () => {
    expect(lfsSha256OfEtag(`"${SHA}"`)).toBe(SHA);
    expect(lfsSha256OfEtag(`W/"${SHA}"`)).toBe(SHA);
    expect(lfsSha256OfEtag(` W/"${SHA.toUpperCase()}" `)).toBe(SHA);
    expect(lfsSha256OfEtag(`"sha256:${SHA}"`)).toBe(SHA);
    expect(lfsSha256OfEtag(SHA)).toBe(SHA);
  });

  it('is undefined for a git-sha1 (non-LFS) etag, an empty one, or none', () => {
    expect(lfsSha256OfEtag(`"${SHA1}"`)).toBeUndefined();
    expect(lfsSha256OfEtag(`W/"${SHA1}"`)).toBeUndefined();
    expect(lfsSha256OfEtag('""')).toBeUndefined();
    expect(lfsSha256OfEtag(null)).toBeUndefined();
    expect(lfsSha256OfEtag(undefined)).toBeUndefined();
  });
});

describe('expectedHubFileDigest', () => {
  it('an LFS file: sha256 from X-Linked-Etag, size from X-Linked-Size', () => {
    const headers = headersOf({ [HF_LINKED_ETAG_HEADER]: `"${SHA}"`, [HF_LINKED_SIZE_HEADER]: '7', 'content-length': '99' });
    expect(expectedHubFileDigest('m.gguf', headers, 1)).toEqual({ path: 'm.gguf', sha256: SHA, bytes: 7, digestAlg: 'sha256' });
  });

  it('a non-LFS file: size only (Content-Length, else the catalog size), digestAlg none', () => {
    const sha1 = headersOf({ [HF_LINKED_ETAG_HEADER]: `"${SHA1}"`, 'content-length': '7' });
    expect(expectedHubFileDigest('c.json', sha1, 1)).toEqual({ path: 'c.json', sha256: '', bytes: 7, digestAlg: 'none' });
    expect(expectedHubFileDigest('c.json', headersOf({}), 5)).toMatchObject({ bytes: 5, digestAlg: 'none' });
    expect(digestAlgSummary([expectedHubFileDigest('c.json', sha1, 1)])).toBe('none');
  });
});

describe('a hub file verified while it streams', () => {
  it('an LFS etag that matches the bytes verifies', async () => {
    const expected = expectedHubFileDigest('m.gguf', headersOf({ [HF_LINKED_ETAG_HEADER]: `W/"${SHA}"`, 'content-length': '7' }), 0);
    await expect(verifyArtifactStream(streamOf(WEIGHTS), expected, newHash)).resolves.toBeUndefined();
  });

  it('regression: an LFS etag the bytes do not match is REFUSED (artifact_digest_mismatch)', async () => {
    const expected = expectedHubFileDigest('m.gguf', headersOf({ [HF_LINKED_ETAG_HEADER]: `"${'0'.repeat(64)}"`, 'content-length': '7' }), 0);
    await expect(verifyArtifactStream(streamOf(WEIGHTS), expected, newHash)).rejects.toMatchObject({ code: 'artifact_digest_mismatch' });
  });

  it('regression: a non-LFS file is NOT refused for lacking a sha256, but its size is still checked', async () => {
    const ok = expectedHubFileDigest('c.json', headersOf({ [HF_LINKED_ETAG_HEADER]: `"${SHA1}"`, 'content-length': '7' }), 0);
    await expect(verifyArtifactStream(streamOf(WEIGHTS), ok, newHash)).resolves.toBeUndefined();
    const short = expectedHubFileDigest('c.json', headersOf({ 'content-length': '8' }), 0);
    const verifier = createArtifactDigestVerifier(short, newHash);
    verifier.update(WEIGHTS);
    await expect(verifier.finish()).rejects.toMatchObject({ code: 'artifact_size_mismatch' });
  });
});

describe('the hub API LFS digest comes first', () => {
  const contradicting = headersOf({ [HF_LINKED_ETAG_HEADER]: `"${'1'.repeat(64)}"`, [HF_LINKED_SIZE_HEADER]: '99', 'content-length': '7' });

  it('regression: the API digest wins over the X-Linked-Etag header, its size over the headers', () => {
    expect(expectedHubFileDigest('m.gguf', contradicting, 1, { sha256: SHA, bytes: 7 })).toEqual({ path: 'm.gguf', sha256: SHA, bytes: 7, digestAlg: 'sha256' });
    expect(expectedDownloadDigest({ hubFile: { path: 'm.gguf', bytes: 1, lfs: { sha256: SHA, bytes: 7 } } }, contradicting)).toMatchObject({ sha256: SHA, bytes: 7 });
  });

  it('regression: an API digest the bytes do not match is REFUSED, even with no header', async () => {
    const expected = expectedHubFileDigest('m.gguf', headersOf({}), 7, { sha256: '2'.repeat(64), bytes: 7 });
    await expect(verifyArtifactStream(streamOf(WEIGHTS), expected, newHash)).rejects.toMatchObject({ code: 'artifact_digest_mismatch' });
  });

  it('regression: an unusable API digest falls back to the header, then to a size check', () => {
    const header = headersOf({ [HF_LINKED_ETAG_HEADER]: `"${SHA}"`, 'content-length': '7' });
    expect(expectedHubFileDigest('m.gguf', header, 1, { sha256: SHA1, bytes: 7 })).toMatchObject({ sha256: SHA, digestAlg: 'sha256' });
    expect(expectedHubFileDigest('m.gguf', headersOf({ 'content-length': '7' }), 1, undefined)).toMatchObject({ bytes: 7, digestAlg: 'none' });
  });
});

describe('expectedDownloadDigest — the one digest-source rule', () => {
  it('an artifact file by its entry, a hub file by the hub headers, anything else unverified', () => {
    const headers = headersOf({ [HF_LINKED_ETAG_HEADER]: `"${SHA}"`, 'x-artifact-digest-alg': 'sha256', 'x-artifact-sha256': SHA });
    expect(expectedDownloadDigest({ artifactFile: { path: 'a.gguf', bytes: 7 } }, headers)).toMatchObject({ sha256: SHA, digestAlg: 'sha256' });
    expect(expectedDownloadDigest({ hubFile: { path: 'h.gguf', bytes: 7 } }, headers)).toMatchObject({ path: 'h.gguf', sha256: SHA, digestAlg: 'sha256' });
    expect(expectedDownloadDigest({}, headers)).toBeUndefined();
  });

  it('regression: an artifact file is still refused with no digest, even when hub headers are present', () => {
    const headers = headersOf({ [HF_LINKED_ETAG_HEADER]: `"${SHA}"` });
    expect(() => expectedDownloadDigest({ artifactFile: { path: 'a.gguf', bytes: 7 } }, headers)).toThrow(/artifact_digest_missing/);
  });
});
