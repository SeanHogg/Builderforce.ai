/**
 * Saving an artifact's files the Studio downloads, each verified while it streams
 * (`saveVerifiedArtifact`). Two steps, in this order:
 *
 *  1. {@link openArtifactExport} — called from the CLICK, before anything is fetched, and the ONE
 *     place that decides where the files go, while a browser picker still has the click's user
 *     activation:
 *     - several files over the Blob threshold ({@link BLOB_SAVE_MAX_BYTES}; a sharded GGUF, a
 *       safetensors set): ONE folder picker (`StudioFiles.openSaveFolder`), and every file — small
 *       ones too — is created inside it, at its manifest path;
 *     - otherwise, or on a host with no folder picker: one file picker per large file
 *       (`StudioFiles.openSaveTarget`), small files saved as Blobs. A host that cannot stream
 *       refuses a large file up front (`artifactTooLargeForBrowser`): it is never collected into
 *       memory.
 *  2. {@link saveArtifactFile} — per fetched file: written chunk by chunk into its target, which
 *     commits only on a clean finish and is aborted on a digest mismatch or any error; or, for a
 *     small file with no target, verified into a Blob and saved as one.
 *
 * ONE abort rule: every target the export hands out is tracked, and a target is aborted at most
 * once and never after it closed — whoever aborts first (the failing save, or the export's own
 * `abort`). A folder export's `abort` discards the folder's files; a per-file export's leaves the
 * files already saved where the person saved them ({@link ArtifactExport.keepsSaved}).
 *
 * A file that does not match its digest is never saved, and fails as a coded `StudioError`.
 */
import {
  ArtifactDigestError,
  cancelBodyThenThrow,
  cleanUpThenThrow,
  collidingPaths,
  type ArtifactFile,
  type ArtifactManifest,
  type DownloadSpanSink,
  type ExpectedArtifactDigest,
} from '@builderforce/model-artifact';
import { saveVerifiedArtifact } from '../../client';
import type { SaveFolder, SaveTarget, SaveTargetOpening, StudioFiles } from '../../host/ModelStudioHost';
import { StudioError } from '../../studioError';

/** The ONE size threshold: at most this many bytes may be collected into a Blob before saving. */
export const BLOB_SAVE_MAX_BYTES = 64 * 1024 * 1024;

/** The threshold, injectable (a test exercises the large-file paths with small files). */
export interface BlobThreshold {
  /** Default {@link BLOB_SAVE_MAX_BYTES}. */
  blobMaxBytes?: number;
}

/** The name a file is saved under: its last path segment. */
export function savedFileName(file: Pick<ArtifactFile, 'path'>): string {
  return file.path.split('/').pop() || file.path;
}

/** Where one export's files go, decided once, from the click. */
export interface ArtifactExport {
  /** Manifest file `index`'s destination: a target, `'cancelled'` (skip it), or `null` (a small file: save as a Blob). */
  targetOf(index: number): Promise<SaveTargetOpening>;
  /**
   * The export failed: abort every target not yet closed or aborted (a folder export also
   * discards every file it created).
   */
  abort(reason: unknown): Promise<void>;
  /**
   * The export succeeded: every file committed. A folder export marks its folder finished
   * (`SaveFolder.finish`), so a later discard by the host never removes it; otherwise a no-op.
   * Called once, after the last file; never after a failure or an abort.
   */
  finish(): Promise<void>;
  /** Whether files saved before a failure stay saved (a per-file export) — a folder export discards them. */
  readonly keepsSaved: boolean;
}

const largeOver = (blobMaxBytes: number) => (file: ArtifactFile) => file.bytes > blobMaxBytes;

/**
 * Decide and open the export's destination. MUST be called synchronously from the click
 * handler, before any network await: the first picker (folder or file) opens before this
 * returns its promise.
 */
export async function openArtifactExport(
  manifestFiles: readonly ArtifactFile[],
  files: StudioFiles,
  { blobMaxBytes = BLOB_SAVE_MAX_BYTES, install }: BlobThreshold & { install?: ArtifactManifest } = {},
): Promise<ArtifactExport> {
  const isLarge = largeOver(blobMaxBytes);
  if ((install || manifestFiles.filter(isLarge).length > 1) && files.openSaveFolder) {
    const conflict = conflictingPaths(manifestFiles);
    // Refused before the person is asked for a folder, where the host is known to have one to ask for.
    if (conflict && files.hasFolderPicker?.()) throw conflict;
    const folder = await files.openSaveFolder(install);
    if (folder === 'cancelled') return { targetOf: async () => 'cancelled', abort: async () => undefined, finish: async () => undefined, keepsSaved: true };
    if (folder) {
      // The host could not say it had a picker: the chosen folder is given back, because a host
      // remembers it until it is discarded or finished.
      if (conflict) await cleanUpThenThrow(conflict, () => folder.discard());
      return folderExport(manifestFiles, folder);
    }
    // No folder picker here: a picker per file, below (the answer came back without a network wait).
  }
  return perFileExport(manifestFiles, files, isLarge);
}

/**
 * A target that knows how it ended. `closing` is set BEFORE `close()` is awaited, so an abort can
 * never land during or after a commit: `abort` reaches only a target that never started closing
 * and was not aborted already — the one abort rule, so no target is ever aborted twice. A close
 * that fails has already ended the target on the host; its own error is the one that surfaces.
 */
function trackedTarget(target: SaveTarget): SaveTarget {
  let state: 'open' | 'closing' | 'aborted' = 'open';
  return {
    write: (chunk) => target.write(chunk),
    async close() {
      state = 'closing';
      await target.close();
    },
    async abort(reason) {
      if (state !== 'open') return;
      state = 'aborted';
      await target.abort(reason);
    },
  };
}

const tracked = (opening: SaveTargetOpening): SaveTargetOpening => (isTarget(opening) ? trackedTarget(opening) : opening);

/**
 * Abort every target (each a no-op once settled); every one is tried, and the first refusal is
 * thrown (an empty file left behind). A caller that aborts BECAUSE of a failure runs this through
 * `cleanUpThenThrow`, so a refusal is reported and never replaces that failure.
 */
async function abortAll(targets: readonly SaveTargetOpening[], reason: unknown): Promise<void> {
  const results = await Promise.allSettled(targets.filter(isTarget).map((target) => target.abort(reason)));
  const refused = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
  if (refused) throw refused.reason;
}

/**
 * The refusal of a file set one folder cannot hold on every platform (`collidingPaths`), or null.
 * Only a folder export is held to it: per file, the person picks each place.
 */
function conflictingPaths(manifestFiles: readonly ArtifactFile[]): StudioError | null {
  const conflict = collidingPaths(manifestFiles.map((file) => file.path));
  return conflict ? new StudioError('artifactPathsConflict', conflict.join(', ')) : null;
}

/** Every file inside the one chosen folder, at its manifest path. */
function folderExport(manifestFiles: readonly ArtifactFile[], folder: SaveFolder): ArtifactExport {
  const targets: SaveTargetOpening[] = [];
  return {
    async targetOf(index) {
      const opening = tracked(await folder.openFile(manifestFiles[index]!.path));
      targets.push(opening);
      return opening;
    },
    async abort(reason) {
      try {
        await abortAll(targets, reason);
      } finally {
        // Every file the export created goes, the closed ones too: a half export is not kept.
        await folder.discard();
      }
    },
    // After the last file committed: the host forgets the folder, so it is never discarded later.
    finish: () => folder.finish(),
    keepsSaved: false,
  };
}

/** A file picker per large file, opened now; a small file has none (it is saved as a Blob). */
async function perFileExport(
  manifestFiles: readonly ArtifactFile[],
  files: StudioFiles,
  isLarge: (file: ArtifactFile) => boolean,
): Promise<ArtifactExport> {
  const targets: SaveTargetOpening[] = [];
  // Only the targets still open are aborted (a tracked target ignores the rest): a closed one is a saved file, and stays.
  const abort = (reason: unknown) => abortAll(targets, reason);
  try {
    for (const file of manifestFiles) {
      if (!isLarge(file)) {
        targets.push(null);
        continue;
      }
      const opened = files.openSaveTarget ? await files.openSaveTarget(savedFileName(file), file.bytes) : null;
      if (opened === null) throw new StudioError('artifactTooLargeForBrowser', savedFileName(file));
      targets.push(tracked(opened));
    }
  } catch (error) {
    // The pickers already opened are aborted; an abort that fails is reported, never the error shown.
    await cleanUpThenThrow(error, () => abort(error));
  }
  // Each file is its own committed save: nothing to finish.
  return { targetOf: async (index) => targets[index] ?? null, abort, finish: async () => undefined, keepsSaved: true };
}

function isTarget(opening: SaveTargetOpening | undefined): opening is SaveTarget {
  return typeof opening === 'object' && opening !== null;
}

/**
 * Write a stream into an opened target and close it when it ends. A write that throws cancels
 * the stream (the fetch stops) and propagates; the caller aborts the target.
 */
async function pipeToTarget(stream: ReadableStream<Uint8Array>, target: SaveTarget): Promise<void> {
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    try {
      await target.write(value);
    } catch (e) {
      await cleanUpThenThrow(e, () => reader.cancel(e));
    }
  }
  await target.close();
}

export interface SaveArtifactFileOptions extends BlobThreshold {
  /** The file's own download span; omitted when the export records one span for all its files. */
  span?: DownloadSpanSink;
  /** Receives the file's resolved digest (an export-level span's `digestAlg`). */
  resolved?: ExpectedArtifactDigest[];
}

/**
 * Save one fetched file: into its `target` when it has one, else (a small file) as a Blob.
 * Large files never take the Blob path — {@link openArtifactExport} refused them already. A
 * failure aborts the target (once: a tracked target ignores the export's later abort).
 */
export async function saveArtifactFile(
  res: Response,
  file: ArtifactFile,
  files: StudioFiles,
  target: SaveTargetOpening,
  { blobMaxBytes = BLOB_SAVE_MAX_BYTES, span, resolved }: SaveArtifactFileOptions = {},
): Promise<void> {
  try {
    if (isTarget(target)) {
      await saveVerifiedArtifact(res, file, (verified) => pipeToTarget(verified, target), span, resolved);
      return;
    }
    // Refused before a byte is read: the body nothing will read is released first.
    if (largeOver(blobMaxBytes)(file)) await cancelBodyThenThrow(res, new StudioError('artifactTooLargeForBrowser', savedFileName(file)));
    const blob = await saveVerifiedArtifact(res, file, (verified) => new Response(verified).blob(), span, resolved);
    await files.saveBlob(blob, savedFileName(file));
  } catch (e) {
    const failure = studioFailureOf(e, file);
    // A target the verified stream never reached (no body, a refused digest) is aborted too; an
    // abort that fails (the empty file stays) is reported, and the real failure is the one shown.
    if (isTarget(target)) await cleanUpThenThrow(failure, () => target.abort(e));
    throw failure;
  }
}

/**
 * The failure a person is shown: a digest the file does not match (or cannot be checked against)
 * is `artifactDigestMismatch` naming the file — never an HTTP download failure — with the digest
 * error kept as its cause, and its code in the machine-readable message (a span's `error`, a
 * log); any other failure is itself.
 */
function studioFailureOf(e: unknown, file: ArtifactFile): unknown {
  if (!(e instanceof ArtifactDigestError)) return e;
  const failure = new StudioError('artifactDigestMismatch', savedFileName(file));
  return Object.assign(failure, { cause: e, message: `${failure.message}: ${e.message}` });
}
