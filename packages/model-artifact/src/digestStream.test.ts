import type { ArtifactDigestAlg } from './manifest';
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ARTIFACT_DIGEST_PART_BYTES, fileDigest, type Sha256 } from './digest';
import {
  ARTIFACT_DIGEST_ALG_HEADER,
  ARTIFACT_SHA256_HEADER,
  ArtifactDigestError,
  createArtifactDigestVerifier,
  digestAlgSummary,
  expectedArtifactDigest,
  verifyArtifactStream,
  verifyingTransform,
  type ExpectedArtifactDigest,
} from './digestStream';
import { finishDownloadStage, startStage } from './telemetry';

const newHash = () => createHash('sha256');
const sha256: Sha256 = async (bytes) => new Uint8Array(createHash('sha256').update(bytes).digest());

/** `bytes` cut into `size`-byte chunks, as a transport might deliver them. */
function chunks(bytes: Uint8Array, size: number): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let at = 0; at < bytes.byteLength; at += size) out.push(bytes.subarray(at, at + size));
  return out;
}

async function expectedFor(bytes: Uint8Array, digestAlg: ArtifactDigestAlg): Promise<ExpectedArtifactDigest> {
  return { path: 'model.gguf', bytes: bytes.byteLength, digestAlg, sha256: await fileDigest(bytes, digestAlg, sha256) };
}

async function verify(bytes: Uint8Array, expected: ExpectedArtifactDigest, chunkSize: number): Promise<void> {
  const verifier = createArtifactDigestVerifier(expected, newHash);
  for (const chunk of chunks(bytes, chunkSize)) verifier.update(chunk);
  await verifier.finish();
}

const bigFile = (): Uint8Array => {
  // Two full 32 MiB parts and a short third, with content that differs per part.
  const bytes = new Uint8Array(2 * ARTIFACT_DIGEST_PART_BYTES + 5);
  for (let i = 0; i < bytes.length; i += 4096) bytes[i] = (i / 4096) % 251;
  return bytes;
};

describe('createArtifactDigestVerifier', () => {
  it('accepts a whole-file sha256 fed in any chunking', async () => {
    const bytes = new TextEncoder().encode('WEIGHTS');
    const expected = await expectedFor(bytes, 'sha256');
    await verify(bytes, expected, 1);
    await verify(bytes, expected, 3);
    await verify(bytes, expected, 64);
  });

  it('computes sha256-parts-32MiB as fileDigest does, whatever the chunks cut across part boundaries', async () => {
    const bytes = bigFile();
    const expected = await expectedFor(bytes, 'sha256-parts-32MiB');
    await verify(bytes, expected, 7 * 1024 * 1024);
    await verify(bytes, expected, ARTIFACT_DIGEST_PART_BYTES);
  });

  it('defines an empty file and an exact multiple of the part size as fileDigest does', async () => {
    const empty = new Uint8Array(0);
    await verify(empty, await expectedFor(empty, 'sha256-parts-32MiB'), 1);
    const exact = new Uint8Array(ARTIFACT_DIGEST_PART_BYTES);
    await verify(exact, await expectedFor(exact, 'sha256-parts-32MiB'), 5 * 1024 * 1024);
  });

  it('a digest mismatch is artifact_digest_mismatch', async () => {
    const bytes = new TextEncoder().encode('WEIGHTS');
    const expected = await expectedFor(new TextEncoder().encode('OTHERS!'), 'sha256');
    const failure = await verify(bytes, expected, 4).catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(ArtifactDigestError);
    expect((failure as ArtifactDigestError).code).toBe('artifact_digest_mismatch');
  });

  it('a short or long file is artifact_size_mismatch', async () => {
    const bytes = new TextEncoder().encode('WEIGHTS');
    const expected = await expectedFor(bytes, 'sha256');
    await expect(verify(bytes.subarray(0, 3), expected, 2)).rejects.toMatchObject({ code: 'artifact_size_mismatch' });
    await expect(verify(new TextEncoder().encode('WEIGHTS+'), expected, 2)).rejects.toMatchObject({ code: 'artifact_size_mismatch' });
  });
});

describe('expectedArtifactDigest', () => {
  const HEX = 'a'.repeat(64);
  const headers = (entries: Record<string, string>) => new Headers(entries);

  it('takes the file entry first', () => {
    const fromEntry = expectedArtifactDigest(
      { path: 'm', bytes: 1, sha256: HEX.toUpperCase(), digestAlg: 'sha256-parts-32MiB' },
      headers({ [ARTIFACT_SHA256_HEADER]: 'b'.repeat(64), [ARTIFACT_DIGEST_ALG_HEADER]: 'sha256' }),
    );
    expect(fromEntry).toEqual({ path: 'm', bytes: 1, sha256: HEX, digestAlg: 'sha256-parts-32MiB' });
  });

  it('falls back to the response headers', () => {
    const fromHeaders = expectedArtifactDigest(
      { path: 'm', bytes: 1 },
      headers({ [ARTIFACT_SHA256_HEADER]: HEX, [ARTIFACT_DIGEST_ALG_HEADER]: 'sha256-parts-32MiB' }),
    );
    expect(fromHeaders.digestAlg).toBe('sha256-parts-32MiB');
    expect(fromHeaders.sha256).toBe(HEX);
  });

  it('regression: an absent algorithm is sha256 (the §2 contract, fileDigestAlg and bfi alg())', () => {
    expect(expectedArtifactDigest({ path: 'm', bytes: 1, sha256: HEX }, headers({})).digestAlg).toBe('sha256');
    expect(expectedArtifactDigest({ path: 'm', bytes: 1 }, headers({ [ARTIFACT_SHA256_HEADER]: HEX })).digestAlg).toBe('sha256');
  });

  it('regression: a digest pairs only with its own source algorithm — a header algorithm never re-labels the entry digest', () => {
    const got = expectedArtifactDigest({ path: 'm', bytes: 1, sha256: HEX }, headers({ [ARTIFACT_DIGEST_ALG_HEADER]: 'sha256-parts-32MiB' }));
    expect(got).toEqual({ path: 'm', bytes: 1, sha256: HEX, digestAlg: 'sha256' });
  });

  it('refuses an unknown algorithm rather than skipping the check', () => {
    const md5 = { path: 'm', bytes: 1, sha256: HEX, digestAlg: 'md5' as never };
    expect(() => expectedArtifactDigest(md5, null)).toThrow(/artifact_digest_alg_missing: m \(unknown md5\)/);
    expect(() => expectedArtifactDigest({ path: 'm', bytes: 1 }, headers({ [ARTIFACT_SHA256_HEADER]: HEX, [ARTIFACT_DIGEST_ALG_HEADER]: 'md5' }))).toThrow(
      expect.objectContaining({ code: 'artifact_digest_alg_missing' }),
    );
  });

  it('refuses a file with no digest anywhere', () => {
    expect(() => expectedArtifactDigest({ path: 'm', bytes: 1, digestAlg: 'sha256' }, null)).toThrow(
      expect.objectContaining({ code: 'artifact_digest_missing' }),
    );
  });
});

describe('verifyingTransform and verifyArtifactStream', () => {
  const streamOf = (...parts: string[]) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
        controller.close();
      },
    });

  it('passes a matching body through unchanged', async () => {
    const expected = await expectedFor(new TextEncoder().encode('WEIGHTS'), 'sha256');
    const out = streamOf('WEI', 'GHTS').pipeThrough(verifyingTransform(createArtifactDigestVerifier(expected, newHash)));
    expect(await new Response(out).text()).toBe('WEIGHTS');
  });

  it('errors the readable side instead of closing it when the body does not match', async () => {
    const expected = await expectedFor(new TextEncoder().encode('WEIGHTS'), 'sha256');
    const out = streamOf('WEI', 'RDOS').pipeThrough(verifyingTransform(createArtifactDigestVerifier(expected, newHash)));
    await expect(new Response(out).text()).rejects.toMatchObject({ code: 'artifact_digest_mismatch' });
  });

  it('verifies a stream to its end', async () => {
    const expected = await expectedFor(new TextEncoder().encode('WEIGHTS'), 'sha256-parts-32MiB');
    await verifyArtifactStream(streamOf('WE', 'IGHTS'), expected, newHash);
    await expect(verifyArtifactStream(streamOf('WEIGHT'), expected, newHash)).rejects.toMatchObject({ code: 'artifact_size_mismatch' });
  });
});

describe('download spans', () => {
  it('names the digest algorithms of a download', () => {
    expect(digestAlgSummary([])).toBe('unknown');
    expect(digestAlgSummary([{ digestAlg: 'sha256' }, { digestAlg: 'sha256' }])).toBe('sha256');
    expect(digestAlgSummary([{ digestAlg: 'sha256' }, { digestAlg: 'sha256-parts-32MiB' }])).toBe('sha256,sha256-parts-32MiB');
  });

  it('records outcome verified, or failed with the error', () => {
    const metrics = { host: 'vsix', files: 1, bytes: 7, digestAlg: 'sha256' };
    const ok = finishDownloadStage(startStage('download', 't', () => 0), metrics);
    expect(ok).toMatchObject({ kind: 'own_model.download', attributes: { ...metrics, outcome: 'verified' } });
    expect(ok.attributes.missingMetrics).toBeUndefined();
    const failed = finishDownloadStage(startStage('download', 't', () => 0), metrics, new ArtifactDigestError('artifact_digest_mismatch', 'm'));
    expect(failed.attributes.outcome).toBe('failed');
    expect(failed.error).toBe('artifact_digest_mismatch: m');
  });
});
