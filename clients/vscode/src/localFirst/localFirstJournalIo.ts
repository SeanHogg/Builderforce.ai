/**
 * The VSIX store's journal file (`local-first-v3.journal`) over `node:fs` (G03).
 *
 * One frame per committed transaction — a `BFJF2` delta of the rows the commit changed,
 * from `@builderforce/local-first` — fsynced before the commit is acknowledged. What this
 * module adds over a naive append, and why:
 *
 *   - THE COMMITTED PREFIX IS TRACKED IN MEMORY. The offset where the committed frames
 *     end is known from the open and advanced by every append and every applied tail; a
 *     file longer than it has a torn tail, which is cut before the next frame lands (only
 *     ever by the lock holder — a lock-free reader never truncates).
 *   - ANOTHER WINDOW'S COMMIT IS A POSITIONAL TAIL READ. Every VS Code window shares this
 *     file. `readTail` reads from the tracked offset to EOF and returns the complete delta
 *     frames there; the store applies them and `advance`s. Only a different FILE (another
 *     window compacted: new inode/birth time) or a base frame in the tail forces a full
 *     `load`.
 *   - OPEN IS ASYNC AND CHUNKED. `load` reads the file and folds it with `scanJournalStateAsync`,
 *     giving the thread back between frames; a store of many small frames never blocks the
 *     host for more than one frame's work.
 *   - COMPACTION IS A STREAM. `compact` writes a sequence of bounded frames to a temp file,
 *     fsyncs, renames — never one multi-megabyte buffer. `publishCompacted` is the second
 *     half of the two-phase compaction: a pre-written temp is caught up, re-fsynced and
 *     renamed, so the cross-window lock is held for the catch-up + rename only, never for
 *     streaming the whole rewrite.
 *   - THE TAIL IS COUNTED. `tail()` is the commit frames and bytes since the last base, the
 *     figure the shared `shouldCompactJournal` policy is measured against.
 *
 * The file is `local-first-v3.journal`, not v2: v2 holds only `BFJF1` frames, and a window
 * still on an older VSIX that scanned a v3 file would stop at the first delta and then
 * TRUNCATE the file to that prefix on its next append. A new name keeps old windows away.
 * The types this speaks in live in `localFirstJournalTypes.ts`. No `vscode` import.
 */

import nodeFs from "node:fs";
import type { FileHandle } from "node:fs/promises";
import nodePath from "node:path";
import {
  mintJournalGeneration,
  readJournalTailAsync,
  snapshotFrames,
  scanJournalStateAsync,
} from "@builderforce/local-first";
import { LocalFirstStoreCorruptError } from "./localFirstCorruption";
import { fsyncDirectory, renameDurably, temporaryPathFor, writeFrameFile, writeWhole } from "./localFirstAtomicFile";
import { yieldToEventLoop } from "./localFirstEventLoop";
import { readFileInChunks } from "./localFirstFileRead";
import { readBaseGeneration } from "./localFirstJournalHeader";
import {
  sameFile,
  type FileIdentity,
  type JournalOpen,
  type LoadedJournal,
  type NodeJournalIo,
  type NodeJournalIoOptions,
  type TailRead,
} from "./localFirstJournalTypes";

// What the journal's own tests import from here: the identity comparison and its stage-timing vocabulary.
export { sameFile, type FileIdentity, type JournalStageTiming } from "./localFirstJournalTypes";

const fs = nodeFs.promises;

/** A failed append could not restore the previous end. The owning transaction must recover it under the lock. */
export class JournalAppendRollbackError extends AggregateError {
  constructor(readonly offset: number, writeError: unknown, rollbackError: unknown) {
    super([writeError, rollbackError], "Journal append and rollback both failed");
  }
}


export const JOURNAL_FILE = "local-first-v3.journal";
/** Only ever READ (the one-time import) — never written to, so a rollback still finds it whole. */
export const LEGACY_JOURNAL_FILE = "local-first-v2.journal";

function identityOf(stat: nodeFs.BigIntStats, generation?: string): FileIdentity {
  return generation === undefined
    ? { ino: stat.ino, birthtimeNs: stat.birthtimeNs }
    : { ino: stat.ino, birthtimeNs: stat.birthtimeNs, generation };
}

const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === "ENOENT";

export function createNodeJournalIo(directory: string, options: NodeJournalIoOptions = {}): NodeJournalIo {
  const onStageTiming = options.onStageTiming;
  const report = options.onBackgroundError ?? ((error: unknown) => console.warn("local-first: journal cleanup failed", error));
  const journalFile = nodePath.join(directory, options.fileName ?? JOURNAL_FILE);
  let committedBytes = 0;
  let frameCount = 0;
  let tailFrames = 0;
  let tailBytes = 0;
  let identity: FileIdentity | undefined;
  let opened = false;
  let version = 0;
  let needsDirectorySync = false;

  /** The ONE fsync of a commit frame, timed as `commit.fsync` (a single append, or a group commit's barrier). */
  const timedSync = async (handle: FileHandle): Promise<void> => {
    const fsyncStarted = onStageTiming ? Date.now() : 0;
    await handle.sync();
    if (needsDirectorySync) {
      await fsyncDirectory(directory);
      needsDirectorySync = false;
    }
    if (onStageTiming) onStageTiming({ stage: "commit.fsync", ms: Date.now() - fsyncStarted });
  };

  const statOrUndefined = async (): Promise<nodeFs.BigIntStats | undefined> => {
    try {
      return await fs.stat(journalFile, { bigint: true });
    } catch (error) {
      if (isMissing(error)) return undefined;
      throw error;
    }
  };

  const load = async (pause: () => Promise<void> = yieldToEventLoop): Promise<LoadedJournal> => {
    const started = onStageTiming ? Date.now() : 0;
    let handle: FileHandle;
    try {
      handle = await fs.open(journalFile, "r");
    } catch (error) {
      if (isMissing(error)) {
        return { latest: undefined, frames: 0, committedBytes: 0, tailFrames: 0, tailBytes: 0, identity: undefined };
      }
      throw error;
    }
    let raw: Buffer;
    let stat: nodeFs.BigIntStats;
    try {
      stat = await handle.stat({ bigint: true });
      raw = await readFileInChunks(handle, Number(stat.size), pause);
    } finally {
      await handle.close();
    }
    if (onStageTiming) onStageTiming({ stage: "import.load", ms: Date.now() - started, detail: `${stat.size} bytes` });
    if (raw.byteLength === 0) {
      return { latest: undefined, frames: 0, committedBytes: 0, tailFrames: 0, tailBytes: 0, identity: identityOf(stat) };
    }
    const decodeStarted = onStageTiming ? Date.now() : 0;
    const scan = await scanJournalStateAsync(raw, pause);
    if (onStageTiming) onStageTiming({ stage: "import.decode", ms: Date.now() - decodeStarted, detail: `${scan.frames} frames` });
    return {
      get latest() { return scan.state?.view(); },
      state: scan.state,
      frames: scan.frames,
      committedBytes: scan.committedBytes,
      tailFrames: scan.tailFrames,
      tailBytes: scan.tailBytes,
      identity: identityOf(stat, scan.generation),
      corrupt: scan.corrupt,
      baseClosed: scan.baseClosed,
    };
  };

  const adopt = (loaded: LoadedJournal): void => {
    // Tracking a damaged journal would let the next append cut everything after the damage.
    if (loaded.corrupt) throw new LocalFirstStoreCorruptError(journalFile);
    committedBytes = loaded.committedBytes;
    frameCount = loaded.frames;
    tailFrames = loaded.tailFrames;
    tailBytes = loaded.tailBytes;
    identity = loaded.identity;
    opened = true;
    version += 1;
  };

  const open = async (pause?: () => Promise<void>): Promise<JournalOpen> => {
    const loaded = await load(pause);
    adopt(loaded);
    return { latest: loaded.latest, frames: loaded.frames };
  };

  /** `readTailUntimed`, naming a reload (another window compacted) in the stage timings beside `import.load`. */
  const readTail = async (): Promise<TailRead> => {
    const started = onStageTiming ? Date.now() : 0;
    const read = await readTailUntimed();
    if (onStageTiming && opened && read.kind === "reload") {
      onStageTiming({ stage: "commit.reload", ms: Date.now() - started, detail: "another window compacted" });
    }
    return read;
  };

  const readTailUntimed = async (): Promise<TailRead> => {
    if (!opened) return { kind: "reload" };
    const stat = await statOrUndefined();
    if (!stat) return identity === undefined && committedBytes === 0 ? { kind: "unchanged" } : { kind: "reload" };
    const size = Number(stat.size);
    if (!sameFile(identityOf(stat), identity)) return { kind: "reload" };
    if (size < committedBytes) return { kind: "reload" };
    // With a tracked generation even an equal-size file may be a different one: check its header first.
    if (size === committedBytes && identity?.generation === undefined) return { kind: "unchanged" };
    const handle = await fs.open(journalFile, "r");
    let bytes: Buffer;
    try {
      // The file may have been replaced between the stat and the open: trust the handle's.
      const current = await handle.stat({ bigint: true });
      const currentSize = Number(current.size);
      if (!sameFile(identityOf(current), identity) || currentSize < committedBytes) return { kind: "reload" };
      // Stat identity is weak on NTFS: the base generation the file opens with must still be the tracked one.
      // A header with no generation (an older build's file on a reused inode) is a different file too.
      if (identity?.generation !== undefined && (await readBaseGeneration(handle)) !== identity.generation) return { kind: "reload" };
      if (currentSize === committedBytes) return { kind: "unchanged" };
      bytes = await readFileInChunks(handle, currentSize - committedBytes, yieldToEventLoop, undefined, committedBytes);
    } finally {
      await handle.close();
    }
    const tail = await readJournalTailAsync(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength), yieldToEventLoop);
    if (tail.needsReload || tail.damaged) return { kind: "reload" };
    if (tail.deltas.length === 0) return { kind: "unchanged" };
    return { kind: "deltas", deltas: tail.deltas, consumedBytes: tail.consumedBytes };
  };

  // A reader may already track an unsynced frame. Restoring the prefix in a distinct file lets even a reader that
  // missed the shorter intermediate length detect that its offset was invalidated. The existing BFJF bytes are kept.
  const restorePrefix = async (bytes: number): Promise<void> => {
    const temp = temporaryPathFor(journalFile);
    try {
      await fs.copyFile(journalFile, temp, nodeFs.constants.COPYFILE_FICLONE);
      const handle = await fs.open(temp, "r+");
      try {
        await handle.truncate(bytes);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await renameDurably(temp, journalFile, true);
    } finally {
      await fs.rm(temp, { force: true }).catch(report);
    }
  };

  return {
    journalFile,
    load,
    adopt,
    open,
    readTail,
    advance(read) {
      committedBytes += read.consumedBytes;
      frameCount += read.deltas.length;
      tailFrames += read.deltas.length;
      tailBytes += read.consumedBytes;
      version += 1;
    },
    tail: () => ({ frames: tailFrames, bytes: tailBytes }),
    frames: () => frameCount,
    committedBytes: () => committedBytes,
    identity: () => identity,
    epoch: () => version,
    async append(frame: Uint8Array, options?: { sync?: boolean }) {
      const durable = options?.sync ?? true;
      if (!opened) await open();
      await fs.mkdir(directory, { recursive: true });
      // Read-write + create, NOT "a+": on Windows an append-mode handle has no
      // FILE_WRITE_DATA right, so ftruncate fails EPERM, and on POSIX an append
      // handle ignores the positional write below.
      const handle = await fs.open(journalFile, nodeFs.constants.O_RDWR | nodeFs.constants.O_CREAT);
      if (committedBytes === 0) needsDirectorySync = true;
      try {
        // A torn tail from a crashed append is not a commit: cut it before the next frame.
        const stat = await handle.stat({ bigint: true });
        const written = identityOf(stat);
        if (stat.size !== BigInt(committedBytes)) await handle.truncate(committedBytes);
        try {
          const writeStarted = onStageTiming ? Date.now() : 0;
          await writeWhole(handle, frame, committedBytes);
          if (onStageTiming) onStageTiming({ stage: "commit.write", ms: Date.now() - writeStarted, detail: `${frame.byteLength} bytes` });
          // The frame is durable only after fsync. Callers are not told the write
          // was saved until this returns (or, unsynced, until the group commit's `sync()` does).
          if (durable) await timedSync(handle);
        } catch (error) {
          // A frame that may be complete on disk but was never acknowledged must not be
          // taken for a commit by another window's tail read.
          try {
            await restorePrefix(committedBytes);
          } catch (rollbackError) {
            throw new JournalAppendRollbackError(committedBytes, error, rollbackError);
          }
          throw error;
        }
        // Appending does not change the base generation: keep it while the file is the same one.
        identity = identity?.ino === written.ino && identity.generation !== undefined ? { ...written, generation: identity.generation } : written;
      } finally {
        // A close error must not hide a complete append from the batch's barrier or turn a durable append into a retry.
        await handle.close().catch(report);
      }
      committedBytes += frame.byteLength;
      frameCount += 1;
      tailFrames += 1;
      tailBytes += frame.byteLength;
      opened = true;
      version += 1;
    },
    async sync() {
      // fsync is per FILE, not per handle (FlushFileBuffers on Windows, the inode's pages on POSIX): a handle opened now
      // makes every frame the batch wrote through its own handles durable.
      const handle = await fs.open(journalFile, "r+");
      try {
        await timedSync(handle);
      } finally {
        await handle.close().catch(report);
      }
    },
    truncate: restorePrefix,
    async compact(snapshot, pause = yieldToEventLoop) {
      const generation = mintJournalGeneration();
      const frames = snapshotFrames(snapshot, pause, undefined, generation);
      const compactStart = onStageTiming ? Date.now() : 0;
      await fs.mkdir(directory, { recursive: true });
      const temporary = temporaryPathFor(journalFile);
      const written = await writeFrameFile(temporary, frames);
      try {
        await renameDurably(temporary, journalFile, true);
      } catch (error) {
        await fs.rm(temporary, { force: true });
        throw error;
      }
      if (onStageTiming) onStageTiming({ stage: "import.persist", ms: Date.now() - compactStart, detail: `${written.frames} frames, ${written.bytes} bytes` });
      const stat = await statOrUndefined();
      committedBytes = written.bytes;
      frameCount = written.frames;
      tailFrames = 0;
      tailBytes = 0;
      identity = stat ? identityOf(stat, generation) : undefined; // the base this host just wrote
      opened = true;
      version += 1;
    },
    async publishCompacted(tempPath, tempFrames, catchUp, generation) {
      let handle: FileHandle | undefined;
      try {
        handle = await fs.open(tempPath, "r+");
        const copied = await catchUp(handle, (await handle.stat()).size, committedBytes);
        // Crash-safety: the caught-up tail is durable only after this fsync; the rename
        // below must never publish frames that can vanish on a crash.
        await handle.sync();
        await handle.close();
        handle = undefined;
        await renameDurably(tempPath, journalFile, true);
        const stat = await statOrUndefined();
        committedBytes = stat ? Number(stat.size) : 0;
        frameCount = tempFrames + copied.frames;
        // The caught-up frames follow the new base, so they are the new tail (as a reopen counts them).
        tailFrames = copied.frames;
        tailBytes = copied.bytes;
        identity = stat ? identityOf(stat, generation) : undefined;
        opened = true;
        version += 1;
      } catch (error) {
        if (handle) await handle.close().catch(() => undefined);
        await fs.rm(tempPath, { force: true }).catch(() => undefined);
        throw error;
      }
    },
    async discardCompacted(tempPath) {
      await fs.rm(tempPath, { force: true }).catch(() => undefined);
    },
  };
}
