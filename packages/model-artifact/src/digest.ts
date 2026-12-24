/**
 * Artifact file digests — the ONE definition of every `ArtifactFile.digestAlg`
 * (docs/specs/own-model.md §2), and the header budget every upload door validates with.
 *
 * A multi-GB file uploaded in parts cannot be re-read in one Worker request to compute a plain
 * sha256, so its digest is defined over its PARTS instead: `sha256-parts-32MiB` is sha256 over
 * the concatenation of the ordered raw 32-byte sha256 digests of the file's fixed
 * {@link ARTIFACT_DIGEST_PART_BYTES} parts (the last part may be short). The server computes it
 * at complete in O(parts) from the per-part digests it verified on arrival; a verifier computes
 * it while streaming the file, hashing each 32 MiB slice. A single-request upload keeps `sha256`.
 *
 * Pure: the sha256 primitive is injected (WebCrypto `subtle.digest`, Node `createHash`, …).
 */
import type { ArtifactDigestAlg, ArtifactFile } from './manifest.js';

/** The fixed part size `sha256-parts-32MiB` is defined over (and the chunked upload's part size). */
export const ARTIFACT_DIGEST_PART_BYTES = 32 * 1024 * 1024;

/**
 * How many of a file's first bytes every upload door hands the format validator — the same for a
 * small upload and a chunked one, so both doors apply the same rule. Large enough for a GGUF
 * header's leading KVs (`general.architecture` is written first) and a LoRA adapter's safetensors
 * JSON header (hundreds of tensor entries).
 */
export const ARTIFACT_HEADER_BYTES = 1024 * 1024;

export type Sha256 = (bytes: Uint8Array) => Promise<Uint8Array>;

/** The algorithm a manifest file entry was digested with (absent = `sha256`, for older manifests). */
export function fileDigestAlg(file: Pick<ArtifactFile, 'digestAlg'>): ArtifactDigestAlg {
  return file.digestAlg ?? 'sha256';
}

const SHA256_HEX = /^[0-9a-f]{64}$/;

/** THE one sha256 spelling a manifest, a header or a part digest may carry: 64 LOWERCASE hex characters. */
export function isSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && SHA256_HEX.test(value);
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Lowercase hex of `bytes` (a digest as the manifest spells it). */
export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += byte.toString(16).padStart(2, '0');
  return out;
}

/**
 * The `sha256-parts-32MiB` digest (lowercase hex) of a file whose ordered part digests are
 * `partSha256Hex` (lowercase hex, part 1 first). Throws on an empty list or a malformed digest.
 */
export async function compositePartDigest(partSha256Hex: readonly string[], sha256: Sha256): Promise<string> {
  if (partSha256Hex.length === 0) throw new Error('model-artifact: a composite digest needs at least one part');
  const joined = new Uint8Array(partSha256Hex.length * 32);
  partSha256Hex.forEach((hex, i) => {
    const lower = hex.toLowerCase();
    if (!isSha256Hex(lower)) throw new Error(`model-artifact: part ${i + 1} digest is not 64 hex characters`);
    joined.set(hexToBytes(lower), i * 32);
  });
  return bytesToHex(await sha256(joined));
}

/**
 * The digest of `bytes` under `alg` (lowercase hex) — what a verifier compares with the manifest's
 * `sha256`. For `sha256-parts-32MiB` the bytes are hashed one 32 MiB slice at a time.
 */
export async function fileDigest(bytes: Uint8Array, alg: ArtifactDigestAlg, sha256: Sha256): Promise<string> {
  if (alg === 'sha256') return bytesToHex(await sha256(bytes));
  if (alg !== 'sha256-parts-32MiB') throw new Error(`model-artifact: unknown digest algorithm ${String(alg)}`);
  const parts: string[] = [];
  for (let at = 0; at < bytes.byteLength || parts.length === 0; at += ARTIFACT_DIGEST_PART_BYTES) {
    parts.push(bytesToHex(await sha256(bytes.subarray(at, at + ARTIFACT_DIGEST_PART_BYTES))));
  }
  return compositePartDigest(parts, sha256);
}

/** The digest algorithms this module can verify; any other `digestAlg` fails verification. */
const ARTIFACT_DIGEST_ALGS: readonly string[] = ['sha256', 'sha256-parts-32MiB'] satisfies ArtifactDigestAlg[];

/** Whether `alg` is one this module can verify (a manifest may name one this build does not know). */
export function isArtifactDigestAlg(alg: unknown): alg is ArtifactDigestAlg {
  return typeof alg === 'string' && ARTIFACT_DIGEST_ALGS.includes(alg);
}

/**
 * Whether `bytes` match the manifest entry `file` (its algorithm, its digest, its size). An
 * unknown `digestAlg` is never treated as a known one: the file does not verify.
 */
export async function verifyArtifactFile(file: Pick<ArtifactFile, 'sha256' | 'bytes' | 'digestAlg'>, bytes: Uint8Array, sha256: Sha256): Promise<boolean> {
  if (bytes.byteLength !== file.bytes) return false;
  if (!isArtifactDigestAlg(fileDigestAlg(file))) return false;
  return (await fileDigest(bytes, fileDigestAlg(file), sha256)) === file.sha256.toLowerCase();
}
