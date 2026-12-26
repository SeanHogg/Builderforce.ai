/**
 * Validate every file of an artifact upload BEFORE anything is registered (docs/specs/own-model.md
 * §4, Artifact upload). Pure: headers and declared sizes come in, a verdict comes out.
 *
 * The format rules (primary, declared sidecars such as an Evermind `tokenizer.json`, a
 * bundle's required files, each file's magic, a GGUF's architecture) are the registry's and
 * live in `@builderforce/model-artifact` `validateArtifactFiles`, which reads only a file's
 * HEADER. {@link validateArtifactHeaders} (headers in hand) and {@link validateArtifactHeadersLazily}
 * (headers asked for one after another, the intake's path) are the only places the API calls it, both over
 * the package's ONE rule, so a small upload (every byte in hand, the header is the whole file) and
 * a chunked one (the first bytes of part 1) are held to the same rule. This module adds only the storage policy the API owns:
 * safe, unique paths and the per-file size limit.
 */
import {
  ARTIFACT_HEADER_BYTES,
  collidingPaths,
  validateArtifactFiles as validateFormatFiles,
  validateArtifactFilesLazily as validateFormatFilesLazily,
  type ArtifactFormat,
} from '@builderforce/model-artifact';
import { MODEL_ARTIFACT_FILE_MAX_BYTES } from '@builderforce/asset-limits';
import { normaliseArtifactPath } from './artifactLayout';

/** A file's first {@link ARTIFACT_HEADER_BYTES} — what every upload door hands the format validator. */
export function headerOf(bytes: Uint8Array): Uint8Array {
  return bytes.byteLength > ARTIFACT_HEADER_BYTES ? bytes.subarray(0, ARTIFACT_HEADER_BYTES) : bytes;
}

/** A file whose bytes are all in this request. */
export interface ArtifactUploadFile {
  path: string;
  bytes: Uint8Array;
  contentType?: string | null;
}

/** A file as the intake sees it before any header is read: its path and declared size. */
export interface ArtifactSizedFile {
  path: string;
  size: number;
  contentType?: string | null;
}

/** A file whose first bytes are already in hand. */
export interface ArtifactHeaderFile extends ArtifactSizedFile {
  /** The file's first bytes (the whole file when it is all in hand). */
  header: Uint8Array;
}

/** Reads ONE file's kept header on request; null when none was kept. */
export type ArtifactHeaderReader<F> = (file: F) => Promise<Uint8Array | null>;

export type ArtifactHeadersVerdict<F> =
  | { ok: true; files: F[]; architecture: string | null }
  | { ok: false; reason: string; path?: string };

export type ArtifactFilesVerdict = ArtifactHeadersVerdict<ArtifactUploadFile>;

const refuse = (reason: string, path?: string): { ok: false; reason: string; path?: string } => ({ ok: false, reason, ...(path ? { path } : {}) });

/** The most files one artifact holds, whichever door it comes through: every step costs a storage call per file. */
export const ARTIFACT_MAX_FILES = 64;

/**
 * Storage policy, checked before a byte is read: at least one file and at most {@link ARTIFACT_MAX_FILES},
 * each path safe (returned normalised), each size positive and within `maxFileBytes`, and no two paths
 * needing one place on some platform (`collidingPaths`, the rule every installer holds the stored
 * manifest to: no installer refuses an artifact accepted here for its paths). A name one platform
 * reserves is NOT refused: Windows cannot create a file named after a device (`CON`, `NUL`), so
 * writing such an artifact there can still fail.
 */
export function checkUploadPaths<F extends { path: string; size: number }>(
  input: readonly F[],
  maxFileBytes: number,
): { ok: true; files: F[] } | { ok: false; reason: string; path?: string } {
  if (input.length === 0) return refuse('an artifact needs at least one file');
  if (input.length > ARTIFACT_MAX_FILES) return refuse(`an artifact holds at most ${ARTIFACT_MAX_FILES} files`);
  const files: F[] = [];
  for (const file of input) {
    const path = normaliseArtifactPath(file.path);
    if (!path) return refuse('unsafe file path', file.path);
    if (!Number.isSafeInteger(file.size) || file.size <= 0) return refuse('empty file', path);
    if (file.size > maxFileBytes) return refuse(`file exceeds ${maxFileBytes} bytes`, path);
    files.push({ ...file, path });
  }
  const collision = collidingPaths(files.map((file) => file.path));
  if (collision) {
    const [first, second] = collision;
    return refuse(`duplicate file path: ${JSON.stringify(first)} and ${JSON.stringify(second)} cannot both exist on every platform`, second);
  }
  return { ok: true, files };
}

/**
 * The path policy, then the registry's format rule over each file's header. The validator reads
 * at most the package's {@link ARTIFACT_HEADER_BYTES} of each file — the ONE header budget, so a small
 * upload (whole file in hand) and a chunked one (part 1's kept head) are judged on the same bytes —
 * and is told the file's full declared size.
 */
export function validateArtifactHeaders<F extends ArtifactHeaderFile>(
  format: ArtifactFormat,
  input: readonly F[],
  maxFileBytes: number,
): ArtifactHeadersVerdict<F> {
  const checked = checkUploadPaths(input, maxFileBytes);
  if (!checked.ok) return checked;
  const verdict = validateFormatFiles(format, checked.files.map((f) => ({ path: f.path, bytes: headerOf(f.header), size: f.size })));
  if (!verdict.ok) return refuse(verdict.reason, verdict.path);
  return { ok: true, files: checked.files, architecture: verdict.architecture };
}

/**
 * The same policy and rule, asking for each file's header only when the rule needs it and keeping
 * none (the intake's path: a chunked upload's headers live in its parts table, and a many-file
 * upload must not load them all at once). How many are read ahead is the reader's own bound. Same {@link ARTIFACT_HEADER_BYTES} budget.
 */
export async function validateArtifactHeadersLazily<F extends ArtifactSizedFile>(
  format: ArtifactFormat,
  input: readonly F[],
  maxFileBytes: number,
  readHeader: ArtifactHeaderReader<F>,
): Promise<ArtifactHeadersVerdict<F>> {
  const checked = checkUploadPaths(input, maxFileBytes);
  if (!checked.ok) return checked;
  const verdict = await validateFormatFilesLazily(format, checked.files, async (f) => {
    const header = await readHeader(f);
    return header ? headerOf(header) : null;
  });
  if (!verdict.ok) return refuse(verdict.reason, verdict.path);
  return { ok: true, files: checked.files, architecture: verdict.architecture };
}

/** Every byte in hand: the header is the whole file, the limit is the single-request one. */
export function validateArtifactFiles(format: ArtifactFormat, input: readonly ArtifactUploadFile[]): ArtifactFilesVerdict {
  const verdict = validateArtifactHeaders(
    format,
    input.map((file) => ({ file, path: file.path, header: file.bytes, size: file.bytes.byteLength })),
    MODEL_ARTIFACT_FILE_MAX_BYTES,
  );
  if (!verdict.ok) return verdict;
  return { ok: true, files: verdict.files.map((f) => ({ ...f.file, path: f.path })), architecture: verdict.architecture };
}

/**
 * The architecture an artifact is stored with: the ONE rule of every path that writes one. What the
 * file's own header says wins, spelled as the file spells it, because that is what the engine reads.
 * A caller's declaration (possibly a spelling variant, so never a refusal) counts only when the header
 * gave none, as for every format but gguf. '' when neither names one (the row then stores null).
 */
export function storedArchitecture(fromHeader: string | null, declared: string | null | undefined): string {
  return fromHeader?.trim() ? fromHeader : (declared?.trim() ?? '');
}

/** The size limit of a file in a single-request upload. */
export const SINGLE_REQUEST_FILE_MAX_BYTES = MODEL_ARTIFACT_FILE_MAX_BYTES;
