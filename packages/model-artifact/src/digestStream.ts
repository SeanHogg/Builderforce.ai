/**
 * Verifying an artifact file WHILE it streams — the ONE download check every host runs
 * (docs/specs/own-model.md §2) before a downloaded file counts as the artifact's.
 *
 * The digest definitions are `digest.ts`'s (`sha256` over the bytes, or `sha256-parts-32MiB`
 * composed by {@link compositePartDigest} from the ordered 32 MiB part digests). This module
 * computes the same digest incrementally, one chunk at a time, so a multi-GB file is never held
 * in memory: a host feeds each chunk as it arrives (or as it reads a written file back) and
 * calls `finish`, which throws a coded {@link ArtifactDigestError} on a short/long file or a
 * digest that does not match.
 *
 * What a file is checked against: the manifest's (or listing's) file entry first, then the
 * download's response headers (`x-artifact-sha256`, `x-artifact-digest-alg`, which the API sends
 * on every file read) — each digest with its own source's algorithm, absent = `sha256`. With no
 * digest, or an unknown algorithm, the download is REFUSED: verification is never skipped. A Hugging Face catalog file (`hf-file`) has no manifest: its digest source is
 * the hub API's LFS oid, then the resolve response's `X-Linked-Etag` ({@link expectedHubFileDigest}),
 * and a small non-LFS file the hub publishes no sha256 for is checked by size (`digestAlg: 'none'`).
 *
 * Pure: the incremental sha256 is injected (Node `createHash('sha256')`, the memory package's
 * `Sha256` in a browser) — both satisfy {@link IncrementalHash} as they are.
 */
import { ARTIFACT_DIGEST_PART_BYTES, bytesToHex, compositePartDigest, fileDigestAlg } from './digest.js';
import type { ArtifactDigestAlg, ArtifactFile } from './manifest.js';

/** The response header carrying a file's digest (lowercase hex). */
export const ARTIFACT_SHA256_HEADER = 'x-artifact-sha256';
/** The response header naming how that digest was computed (an {@link ArtifactDigestAlg}). */
export const ARTIFACT_DIGEST_ALG_HEADER = 'x-artifact-digest-alg';

/** An incremental sha256: fed chunk by chunk, finished once. */
export interface IncrementalHash {
  update(chunk: Uint8Array): unknown;
  digest(): Uint8Array;
}

export type HashFactory = () => IncrementalHash;

export type ArtifactDigestErrorCode =
  /** Neither the file entry nor the response carries a digest. */
  | 'artifact_digest_missing'
  /** Neither the file entry nor the response names a known digest algorithm. */
  | 'artifact_digest_alg_missing'
  /** The file is shorter or longer than its entry says. */
  | 'artifact_size_mismatch'
  /** The bytes do not hash to the entry's digest. */
  | 'artifact_digest_mismatch';

export class ArtifactDigestError extends Error {
  readonly code: ArtifactDigestErrorCode;
  readonly path: string;

  constructor(code: ArtifactDigestErrorCode, path: string, detail?: string) {
    super(`${code}: ${path}${detail ? ` (${detail})` : ''}`);
    this.name = 'ArtifactDigestError';
    this.code = code;
    this.path = path;
  }
}

/**
 * How a download is verified: an artifact digest ({@link ArtifactDigestAlg}), or `none` — a
 * Hugging Face file the hub publishes no sha256 for (a small non-LFS file), checked by size only.
 */
export type DownloadDigestAlg = ArtifactDigestAlg | 'none';

/** What one file is verified against: every field resolved. */
export interface ExpectedArtifactDigest {
  path: string;
  /** Lowercase hex; empty for `digestAlg: 'none'`. */
  sha256: string;
  bytes: number;
  digestAlg: DownloadDigestAlg;
}

/** The part of a response the check reads (a `Headers`). */
export interface DigestHeaders {
  get(name: string): string | null;
}

const DIGEST_ALGS: readonly ArtifactDigestAlg[] = ['sha256', 'sha256-parts-32MiB'];
const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * The digest `file` must match. A digest and its algorithm are a PAIR, never mixed across
 * sources: the entry's own `sha256` with the entry's algorithm ({@link fileDigestAlg}: absent =
 * `sha256`, the §2 contract bfi's `alg()` applies too); else the response's `x-artifact-sha256`
 * with ITS `x-artifact-digest-alg` (absent = `sha256` likewise). Throws `artifact_digest_missing`
 * when neither carries a digest, `artifact_digest_alg_missing` when the paired algorithm is one
 * this module does not know — never letting an unverifiable file through.
 */
export function expectedArtifactDigest(
  file: Pick<ArtifactFile, 'path' | 'bytes'> & Partial<Pick<ArtifactFile, 'sha256' | 'digestAlg'>>,
  headers?: DigestHeaders | null,
): ExpectedArtifactDigest {
  const own = file.sha256 ? { sha256: file.sha256, alg: fileDigestAlg(file) as string } : undefined;
  const header = headers?.get(ARTIFACT_SHA256_HEADER);
  const pair = own ?? (header ? { sha256: header, alg: headers?.get(ARTIFACT_DIGEST_ALG_HEADER) || 'sha256' } : undefined);
  const sha256 = (pair?.sha256 ?? '').toLowerCase();
  if (!pair || !SHA256_HEX.test(sha256)) throw new ArtifactDigestError('artifact_digest_missing', file.path);
  if (!DIGEST_ALGS.includes(pair.alg as ArtifactDigestAlg)) {
    throw new ArtifactDigestError('artifact_digest_alg_missing', file.path, `unknown ${pair.alg}`);
  }
  return { path: file.path, sha256, bytes: file.bytes, digestAlg: pair.alg as ArtifactDigestAlg };
}

/** The Hugging Face resolve response header carrying an LFS file's sha256 (as a quoted etag). */
export const HF_LINKED_ETAG_HEADER = 'x-linked-etag';
/** The Hugging Face resolve response header carrying an LFS file's size. */
export const HF_LINKED_SIZE_HEADER = 'x-linked-size';

/**
 * The LFS sha256 an etag names, or undefined when it names none. Strips a weak `W/` prefix, the
 * quotes and a `sha256:` prefix (bfi's `hf.rs` accepts that spelling of an LFS oid); only a
 * 64-hex value is a sha256 — a small non-LFS file's etag is its 40-hex git blob sha1, never one.
 */
export function lfsSha256OfEtag(etag: string | null | undefined): string | undefined {
  let value = (etag ?? '').trim();
  if (value.startsWith('W/')) value = value.slice(2).trim();
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1).trim();
  value = value.toLowerCase();
  if (value.startsWith('sha256:')) value = value.slice('sha256:'.length);
  return SHA256_HEX.test(value) ? value : undefined;
}

const positiveInt = (raw: string | null | undefined): number | undefined => {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
};

/** An LFS file's digest as the Hugging Face API lists it (`lfs.oid` / `lfs.size`, bfi's `hf.rs` source). */
export interface HubLfsDigest {
  /** Lowercase hex sha256. */
  sha256: string;
  /** 0 = the API gave no size. */
  bytes: number;
}

/**
 * What a Hugging Face (`hf-file`) download is verified against. The digest source, in order:
 *   1. `lfs`, the hub API's LFS oid and size (bfi's `hf.rs` source; `hubLfsDigests` in
 *      local-inference) — the one that holds whatever CDN the download was redirected to;
 *   2. the resolve response's `X-Linked-Etag` (and `X-Linked-Size`), when it reaches the client;
 *   3. neither: a small non-LFS file, checked by size alone (`Content-Length`, else
 *      `fallbackBytes`), reported as `digestAlg: 'none'`.
 * A 64-hex digest the bytes do not match is refused (`artifact_digest_mismatch`); a missing
 * sha256 is never a refusal here.
 */
export function expectedHubFileDigest(path: string, headers: DigestHeaders, fallbackBytes: number, lfs?: HubLfsDigest): ExpectedArtifactDigest {
  const length = positiveInt(headers.get('content-length'));
  const fromApi = lfsSha256OfEtag(lfs?.sha256);
  if (fromApi) return { path, sha256: fromApi, bytes: positiveInt(String(lfs?.bytes)) ?? length ?? fallbackBytes, digestAlg: 'sha256' };
  const sha256 = lfsSha256OfEtag(headers.get(HF_LINKED_ETAG_HEADER));
  if (sha256) return { path, sha256, bytes: positiveInt(headers.get(HF_LINKED_SIZE_HEADER)) ?? length ?? fallbackBytes, digestAlg: 'sha256' };
  return { path, sha256: '', bytes: length ?? fallbackBytes, digestAlg: 'none' };
}

/** What a download is: an artifact file (its manifest entry), a hub file (its path, catalog size and API digest), or neither. */
export interface DownloadDigestSource {
  artifactFile?: Pick<ArtifactFile, 'path' | 'bytes'> & Partial<Pick<ArtifactFile, 'sha256' | 'digestAlg'>>;
  hubFile?: { path: string; bytes: number; lfs?: HubLfsDigest };
}

/**
 * The ONE digest-source rule every host's download runs, resolved from its response before a
 * byte is stored: an artifact file by {@link expectedArtifactDigest} (refused without a digest),
 * a hub file by {@link expectedHubFileDigest} (LFS sha256, else size), anything else unverified.
 */
export function expectedDownloadDigest(source: DownloadDigestSource, headers: DigestHeaders): ExpectedArtifactDigest | undefined {
  if (source.artifactFile) return expectedArtifactDigest(source.artifactFile, headers);
  if (source.hubFile) return expectedHubFileDigest(source.hubFile.path, headers, source.hubFile.bytes, source.hubFile.lfs);
  return undefined;
}

export interface ArtifactDigestVerifier {
  /** Feed the next chunk of the file, in order. */
  update(chunk: Uint8Array): void;
  /** The bytes fed so far. */
  readonly bytes: number;
  /** Resolves when every byte arrived and the digest matches; else a coded {@link ArtifactDigestError}. */
  finish(): Promise<void>;
}

/** An incremental verifier of one file against `expected`. */
export function createArtifactDigestVerifier(expected: ExpectedArtifactDigest, newHash: HashFactory): ArtifactDigestVerifier {
  // `none`: a hub file with no published sha256 — its size is the whole check.
  const sizeOnly = expected.digestAlg === 'none';
  const whole = expected.digestAlg === 'sha256' ? newHash() : undefined;
  const parts: string[] = [];
  let part = newHash();
  let partFill = 0;
  let total = 0;
  return {
    get bytes() {
      return total;
    },
    update(chunk) {
      total += chunk.byteLength;
      if (sizeOnly) return;
      if (whole) {
        whole.update(chunk);
        return;
      }
      // Split the chunk on the fixed part boundaries, wherever the transport cut it.
      for (let at = 0; at < chunk.byteLength; ) {
        const take = Math.min(chunk.byteLength - at, ARTIFACT_DIGEST_PART_BYTES - partFill);
        part.update(chunk.subarray(at, at + take));
        partFill += take;
        at += take;
        if (partFill === ARTIFACT_DIGEST_PART_BYTES) {
          parts.push(bytesToHex(part.digest()));
          part = newHash();
          partFill = 0;
        }
      }
    },
    async finish() {
      if (total !== expected.bytes) {
        throw new ArtifactDigestError('artifact_size_mismatch', expected.path, `${total} of ${expected.bytes} bytes`);
      }
      if (sizeOnly) return;
      let actual: string;
      if (whole) {
        actual = bytesToHex(whole.digest());
      } else {
        // The last part may be short; an empty file is one empty part (as `fileDigest` defines it).
        if (partFill > 0 || parts.length === 0) parts.push(bytesToHex(part.digest()));
        actual = await compositePartDigest(parts, async (bytes) => {
          const h = newHash();
          h.update(bytes);
          return h.digest();
        });
      }
      if (actual !== expected.sha256) {
        throw new ArtifactDigestError('artifact_digest_mismatch', expected.path, `${expected.digestAlg} ${actual} ≠ ${expected.sha256}`);
      }
    },
  };
}

/**
 * A pass-through web stream that verifies what flows through it: the readable side ERRORS
 * (instead of closing) when the file is short, long or does not match, so a store that commits
 * only a body that closed cleanly (`putStream`, Cache Storage `put`) never commits it.
 */
export function verifyingTransform(verifier: ArtifactDigestVerifier): TransformStream<Uint8Array, Uint8Array> {
  return new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      verifier.update(chunk);
      controller.enqueue(chunk);
    },
    async flush() {
      await verifier.finish();
    },
  });
}

/** A web stream of the file's bytes, verified to the end (an existing file read back, a fetched body). */
export async function verifyArtifactStream(
  stream: ReadableStream<Uint8Array>,
  expected: ExpectedArtifactDigest,
  newHash: HashFactory,
): Promise<void> {
  const verifier = createArtifactDigestVerifier(expected, newHash);
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      verifier.update(value);
    }
  } finally {
    reader.releaseLock();
  }
  await verifier.finish();
}

/** The `digestAlg` a download span reports for its files: the one algorithm, or every one joined. */
export function digestAlgSummary(expected: readonly Pick<ExpectedArtifactDigest, 'digestAlg'>[]): string {
  const algs = [...new Set(expected.map((e) => e.digestAlg))];
  return algs.length === 0 ? 'unknown' : algs.join(',');
}
