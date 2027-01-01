/**
 * The write-temp / fsync / rename-over steps every journal rewrite shares (G03): the compaction
 * stream, the import and rebuild `compact`, and the snapshot cache. One owner for the temp
 * name, the whole-write check, the Windows rename retry and the directory fsync.
 */

import nodeFs from "node:fs";
import type { FileHandle } from "node:fs/promises";
import nodePath from "node:path";
import os from "node:os";
import { retryBlockedRename, type RenameRetry } from "@builderforce/agent-tools";
import { sleep } from "../shared/sleep";

const fs = nodeFs.promises;

const WINDOWS_DIRECTORY_OPEN_ERRORS = new Set(["EISDIR", "EPERM", "EACCES", "EINVAL", "ENOTSUP"]);

/** Windows can refuse directory handles. Some Windows hosts allow read-only directory opens but reject FlushFileBuffers. */
export async function fsyncDirectory(directory: string): Promise<void> {
  let handle: FileHandle;
  try {
    handle = await fs.open(directory, "r");
  } catch (error) {
    if (os.platform() === "win32" && WINDOWS_DIRECTORY_OPEN_ERRORS.has((error as NodeJS.ErrnoException).code ?? "")) return;
    throw error;
  }
  try {
    await handle.sync();
  } catch (syncError) {
    try {
      await handle.close();
    } catch (closeError) {
      throw new AggregateError([syncError, closeError], "Directory sync and close both failed");
    }
    // Only the directory metadata barrier is unsupported. File syncs must still fail closed.
    if (os.platform() === "win32" && (syncError as NodeJS.ErrnoException).code === "EPERM") return;
    throw syncError;
  }
  await handle.close();
}

/** A unique sibling temp name for `target`: `<target>.<pid>.<ms>.<base36>.tmp` (what orphan cleanup matches). */
export const temporaryPathFor = (target: string): string =>
  `${target}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;

/** A write the file system cut short is a failed write: publishing it would leave a damaged frame or base. */
export async function writeWhole(handle: FileHandle, frame: Uint8Array, position: number): Promise<void> {
  const { bytesWritten } = await handle.write(frame, 0, frame.byteLength, position);
  if (bytesWritten !== frame.byteLength) {
    throw new Error(`local_first_short_write: wrote ${bytesWritten} of ${frame.byteLength} bytes`);
  }
}

/**
 * Write `frames` to a NEW file at `path`, fsynced before it returns. On any failure the file is
 * removed. Never holds more than one frame in memory.
 */
export async function writeFrameFile(path: string, frames: AsyncIterable<Uint8Array>): Promise<{ bytes: number; frames: number }> {
  let bytes = 0;
  let count = 0;
  try {
    const handle = await fs.open(path, "wx");
    try {
      for await (const frame of frames) {
        await writeWhole(handle, frame, bytes);
        bytes += frame.byteLength;
        count += 1;
      }
      // Crash-safety: the data must be durable before a rename can ever publish it.
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (error) {
    await fs.rm(path, { force: true });
    throw error;
  }
  return { bytes, frames: count };
}

/**
 * Replace `target` with `text` atomically: a unique sibling temp is written, fsynced, renamed over
 * (`renameDurably`) and removed again on any failure, so a reader never sees half a file. For a
 * plain whole-file write; lock files and exclusive creates have their own semantics.
 * `temporaryBase` names the file the temp is a sibling of (default `target`): a caller whose
 * target is not matched by orphan cleanup passes the journal path so a crashed temp is swept.
 * `beforeReplace` runs when the new text is on disk, right before the rename: rejecting leaves the target as it is.
 */
export async function writeFileAtomically(target: string, text: string, temporaryBase: string = target, beforeReplace?: () => Promise<void>): Promise<void> {
  const temporary = temporaryPathFor(temporaryBase);
  try {
    const handle = await fs.open(temporary, "wx");
    try {
      await handle.writeFile(text, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    await beforeReplace?.();
    await renameDurably(temporary, target);
  } catch (error) {
    await fs.rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** The journal's shorter backoff (5 tries, about 300 ms in all): a journal rewrite holds the run's writes. */
const JOURNAL_RENAME_RETRY: RenameRetry = { anyPlatform: true, delays: [20, 40, 80, 160], sleep };

/**
 * Rename `from` over `to` and make the new directory entry durable. A blocked rename (another
 * process holds the file open: antivirus, an indexer, a reader) is retried on every platform
 * through THE shared policy (`retryBlockedRename`); any other error, or the last one, is thrown
 * with `from` still in place for the caller to remove. The directory fsync is best effort:
 * Windows cannot open a directory and that is not a failure.
 */
export async function renameDurably(from: string, to: string, requireDirectorySync = false): Promise<void> {
  // `fs.rename` is read at call time, so a test's spy on it is the rename retried.
  await retryBlockedRename(() => fs.rename(from, to), JOURNAL_RENAME_RETRY);
  const sync = fsyncDirectory(nodePath.dirname(to));
  if (requireDirectorySync) await sync;
  else await sync.catch(() => undefined);
}
