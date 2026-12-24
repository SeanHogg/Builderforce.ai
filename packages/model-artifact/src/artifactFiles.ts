/**
 * The whole file-set rule for one artifact, as the registry states it: which file is the
 * primary, which sidecars may ride beside it, which files a bundle must hold, and each file's
 * magic. The upload store calls this before anything is written; size limits and path safety
 * stay with the host, because they are storage policy, not the format.
 *
 * ONE rule, two drivers. The rule is a generator ({@link validationSteps}) that asks for one
 * file's header at a time (it yields the file's index) and keeps only a small per-file SUMMARY
 * for the cross-file rules — a PEFT adapter's `peft_type`, a GGUF primary's architecture — never
 * the header itself. {@link validateArtifactFiles} answers from bytes already in hand;
 * {@link validateArtifactFilesLazily} reads each header on request, so a many-file upload holds
 * ONE header in memory at a time.
 */
import { artifactFormat, type ArtifactFormat, type ArtifactFormatEntry, type ArtifactSidecar } from './formats.js';
import { readGgufArchitecture } from './gguf.js';
import { adapterConfigPeftType } from './lora.js';
import { validateArtifactFile, validateMagic } from './validators.js';

/** A file the validator will ask the header of: its path and, when only its head is read, its whole size. */
export interface ArtifactFileRef {
  path: string;
  /** The whole file's size, when only its head is read; default the head's length. */
  size?: number;
}

export interface ArtifactFileInput extends ArtifactFileRef {
  /** The file's first bytes (the whole file when it is all in hand). */
  bytes: Uint8Array;
}

/** What the cross-file rules keep of the files whose headers were already dropped. */
export interface ArtifactFilesSummary {
  /** The bundle's `adapter_config.json` `peft_type`; null when there is none. */
  peftType: string | null;
  /** A GGUF primary's `general.architecture`; null otherwise. */
  architecture: string | null;
}

const ADAPTER_CONFIG = 'adapter_config.json';

export type ArtifactFilesResult =
  | {
      ok: true;
      /** The primary file's path; `null` for a bundle, which has no single primary. */
      primary: string | null;
      /** A GGUF primary's `general.architecture`; `null` for every other format. */
      architecture: string | null;
    }
  | { ok: false; reason: string; path?: string };

/** The rule: yields the index of the file whose header it needs next, and is sent that header. */
type ValidationSteps = Generator<number, ArtifactFilesResult, Uint8Array>;

const baseName = (path: string): string => path.split('/').pop() ?? path;

const refuse = (reason: string, path?: string): ArtifactFilesResult => ({ ok: false, reason, ...(path ? { path } : {}) });

function sidecarFor(entry: ArtifactFormatEntry, path: string): ArtifactSidecar | undefined {
  const name = baseName(path).toLowerCase();
  return entry.sidecars.find((sidecar) =>
    sidecar.name !== undefined ? sidecar.name.toLowerCase() === name : sidecar.ext !== undefined && name.endsWith(sidecar.ext.toLowerCase()),
  );
}

function* singleFileSteps(entry: ArtifactFormatEntry, files: readonly ArtifactFileRef[]): ValidationSteps {
  const ext = entry.ext!.toLowerCase();
  const primaries = files.filter((file) => file.path.toLowerCase().endsWith(ext));
  if (primaries.length !== 1) return refuse(`${entry.id}: needs exactly one ${entry.ext} file, found ${primaries.length}`);
  const primary = primaries[0]!;
  const primaryHead: Uint8Array = yield files.indexOf(primary);
  const verdict = validateArtifactFile(entry.id, primary.path, primaryHead, { size: primary.size });
  if (!verdict.ok) return refuse(verdict.reason, primary.path);
  // The summary the architecture rule needs; the header itself is not kept past this step.
  const summary: ArtifactFilesSummary = { peftType: null, architecture: entry.id === 'gguf' ? readGgufArchitecture(primaryHead) : null };

  for (const [index, file] of files.entries()) {
    if (file === primary) continue;
    const sidecar = sidecarFor(entry, file.path);
    if (!sidecar) return refuse(`${entry.id}: ${baseName(file.path)} is not a file this format carries`, file.path);
    const head: Uint8Array = yield index;
    const check = validateMagic(sidecar.validatorId, head);
    if (!check.ok) return refuse(check.reason, file.path);
  }
  return summaryVerdict(entry, primary.path, summary);
}

/** The cross-file rule over the single-file summary: serving refuses an architecture bfi does not run up front, so a GGUF header must name one. */
function summaryVerdict(entry: ArtifactFormatEntry, primary: string, summary: ArtifactFilesSummary): ArtifactFilesResult {
  if (entry.id !== 'gguf') return { ok: true, primary, architecture: null };
  if (!summary.architecture) return refuse('gguf: general.architecture is missing from the header', primary);
  return { ok: true, primary, architecture: summary.architecture };
}

function* bundleSteps(entry: ArtifactFormatEntry, files: readonly ArtifactFileRef[]): ValidationSteps {
  const names = new Set(files.map((file) => baseName(file.path)));
  const missing = entry.requiredFiles.filter((file) => !names.has(file));
  if (missing.length > 0) return refuse(`${entry.id}: missing ${missing.join(', ')}`);
  if (entry.colocated) {
    const members = files.filter((f) => entry.requiredFiles.includes(baseName(f.path)));
    const parents = new Set(members.map((f) => f.path.slice(0, f.path.lastIndexOf('/') + 1)));
    if (parents.size !== 1 || members.length !== entry.requiredFiles.length) {
      return refuse(entry.id + ': required files must occur exactly once in one directory');
    }
  }
  // A PEFT adapter declares its type in the config beside the weights, not in their header:
  // that one field is the summary every weight file is judged against.
  const configIndex = files.findIndex((file) => baseName(file.path) === ADAPTER_CONFIG);
  let peftType: string | null = null;
  if (configIndex >= 0) {
    const configHead: Uint8Array = yield configIndex;
    peftType = adapterConfigPeftType(configHead);
  }
  for (const [index, file] of files.entries()) {
    const head: Uint8Array = yield index;
    const verdict = validateArtifactFile(entry.id, file.path, head, { size: file.size, peftType });
    if (!verdict.ok) return refuse(verdict.reason, file.path);
  }
  return { ok: true, primary: null, architecture: null };
}

function* validationSteps(format: ArtifactFormat, files: readonly ArtifactFileRef[]): ValidationSteps {
  if (files.length === 0) return refuse('an artifact needs at least one file');
  const entry = artifactFormat(format);
  return entry.ext === null ? yield* bundleSteps(entry, files) : yield* singleFileSteps(entry, files);
}

/** Validate the complete file set of an artifact of `format`, every header already in hand. */
export function validateArtifactFiles(format: ArtifactFormat, files: readonly ArtifactFileInput[]): ArtifactFilesResult {
  const steps = validationSteps(format, files);
  let step = steps.next();
  while (!step.done) step = steps.next(files[step.value]!.bytes);
  return step.value;
}

/**
 * Validate the complete file set of an artifact of `format`, reading each file's header only
 * when the rule asks for it — ONE header in memory at a time. `readHead` answering null (no
 * header was kept for the file) refuses the set.
 */
export async function validateArtifactFilesLazily<F extends ArtifactFileRef>(
  format: ArtifactFormat,
  files: readonly F[],
  readHead: (file: F) => Promise<Uint8Array | null>,
): Promise<ArtifactFilesResult> {
  const steps = validationSteps(format, files);
  let step = steps.next();
  while (!step.done) {
    const file = files[step.value]!;
    const head = await readHead(file);
    if (!head || head.byteLength === 0) return refuse(`${file.path}: no header was kept for this file`, file.path);
    step = steps.next(head);
  }
  return step.value;
}
