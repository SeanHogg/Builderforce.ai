/**
 * The vocabulary of the VSIX journal file (`localFirstJournalIo.ts`): what a load, a tail read and a compaction
 * hand around, and how two reads of the file are told apart. Types and one pure comparison only — no I/O — so every
 * module that talks about the journal imports THIS, and `localFirstJournalIo.ts` stays the file lifecycle.
 * No `vscode` import.
 */

import type { FileHandle } from "node:fs/promises";
import type {
  JournalOpenScan,
  JournalStateScan,
  LocalFirstDelta,
  LocalFirstSnapshot,
} from "@builderforce/local-first";

/**
 * One stage of a measured operation. Emitted only when a timing sink is
 * provided (`NodeJournalIoOptions.onStageTiming`), so the default path is
 * zero-overhead. Stage names are stable: `import.load`, `import.decode`,
 * `import.persist`, `commit.write`, `commit.fsync`.
 */
export interface JournalStageTiming {
  stage: string;
  ms: number;
  detail?: string;
}

/** Optional instrumentation. Absent (the default) = no timings computed at all. */
export interface NodeJournalIoOptions {
  /** A handle cleanup failed after the journal operation completed. */
  onBackgroundError?: (error: unknown) => void;
  onStageTiming?: (timing: JournalStageTiming) => void;
  /** The journal's file name in the directory. Default `local-first-v3.journal`; a partitioned store uses v4's. */
  fileName?: string;
}

/** Storage could neither confirm durability nor restore the prior prefix. A caller must reconcile before retrying. */
export class LocalFirstCommitIndeterminateError extends AggregateError {
  readonly code = "local_first_commit_indeterminate";
  constructor(readonly journalFile: string, readonly previousOffset: number, cause: unknown, rollbackError: unknown) {
    super([cause, rollbackError], "Local-first commit outcome indeterminate: journal rollback failed; reopen and reconcile before retrying");
    this.name = "LocalFirstCommitIndeterminateError";
  }
}

/**
 * What identifies THIS file: a compaction replaces it, which changes every field. `ino` and
 * `birthtimeNs` come from BigInt stats (a number `ino` loses precision above 2^53). `generation`
 * is the base generation (`JournalOpenScan.generation`) — the strong identity, since
 * `(ino, birthtime)` is weak on NTFS. Absent for a pre-migration journal; those compare by stat.
 */
export interface FileIdentity {
  ino: bigint;
  birthtimeNs: bigint;
  generation?: string;
}

/** A rollback can replace a file with a copy of its prefix, preserving its base generation. Check both identities. */
export function sameFile(a: FileIdentity | undefined, b: FileIdentity | undefined): boolean {
  if (!a || !b) return a === b;
  return a.ino === b.ino && a.birthtimeNs === b.birthtimeNs
    && (a.generation === undefined || b.generation === undefined || a.generation === b.generation);
}

export interface JournalOpen {
  latest: LocalFirstSnapshot | undefined;
  frames: number;
}

/** A journal read in full; nothing is tracked until it is `adopt`ed. */
export interface LoadedJournal extends JournalOpen {
  /** The indexed state available for a store's first open. */
  state?: JournalStateScan["state"];
  committedBytes: number;
  tailFrames: number;
  tailBytes: number;
  identity: FileIdentity | undefined;
  /** The journal is damaged, not torn. Such a load can be read, never `adopt`ed (which would cut it). */
  corrupt?: JournalOpenScan["corrupt"];
  /** The newest base chain closed, so `latest` is a sound fold up to any damage. */
  baseClosed?: boolean;
}

export type TailRead =
  | { kind: "unchanged" }
  /** The file is not the one this process tracks (another window compacted), or holds a base frame. */
  | { kind: "reload" }
  | { kind: "deltas"; deltas: readonly LocalFirstDelta[]; consumedBytes: number };

/** What a compaction's catch-up copied onto the temp: whole frames and the bytes they span. */
export interface CopiedTail {
  frames: number;
  bytes: number;
}

/**
 * Copies the COMMITTED journal tail onto the temp. `tempEnd` is where the temp currently ends
 * (the WRITE offset into the temp); `journalEnd` is where the journal's committed frames end
 * (the end of the SOURCE range). The SOURCE start is the caller's closure, not an argument.
 */
export type CatchUp = (temp: FileHandle, tempEnd: number, journalEnd: number) => Promise<CopiedTail>;

export interface NodeJournalIo {
  readonly journalFile: string;
  /** Read the whole journal without tracking it. Safe without the lock. */
  load(pause?: () => Promise<void>): Promise<LoadedJournal>;
  /** Track a loaded journal as this process's view of the file. */
  adopt(loaded: LoadedJournal): void;
  /** `load` + `adopt`: the committed state, remembering where it ends. */
  open(pause?: () => Promise<void>): Promise<JournalOpen>;
  /** Complete delta frames after the tracked offset. Side-effect free; safe without the lock. */
  readTail(): Promise<TailRead>;
  /** Count a `deltas` tail as applied. Call synchronously with applying it. */
  advance(read: Extract<TailRead, { kind: "deltas" }>): void;
  /**
   * Append one frame (the lock holder only): cut a torn tail, write, fsync. `{ sync: false }` (a GROUP commit,
   * `localFirstGroupCommit.ts`) writes without the fsync: the frame is not durable until the batch's `sync()`.
   */
  append(frame: Uint8Array, options?: { sync?: boolean }): Promise<void>;
  /** fsync the journal (the lock holder only): every frame appended unsynced before it is durable once this resolves. */
  sync(): Promise<void>;
  /**
   * Cut the FILE back to `bytes` (the lock holder only) without touching what this process tracks: a batch whose fsync
   * failed takes its frames back, and the next `readTail` sees a shorter file and reloads.
   */
  truncate(bytes: number): Promise<void>;
  /** Replace the journal with this snapshot as a new base (temp file, fsync, rename). The lock holder only. */
  compact(snapshot: LocalFirstSnapshot, pause?: () => Promise<void>): Promise<void>;
  /**
   * Two-phase compaction's publish step (the lock holder only). `tempPath` is a temp file a
   * lock-free phase already streamed and FSYNCED. `catchUp` copies the committed frames
   * appended to the journal after it was snapshotted onto the temp's end (see `CatchUp`).
   * The temp is re-fsynced and atomically renamed over the journal, so the rename lands the
   * new base and the caught-up tail in one step. A
   * failure removes the temp and leaves the journal untouched.
   */
  publishCompacted(tempPath: string, tempFrames: number, catchUp: CatchUp, generation: string): Promise<void>;
  /** Remove a temp file a cancelled compaction left behind. */
  discardCompacted(tempPath: string): Promise<void>;
  /** Commit frames and bytes since the last base. */
  tail(): { frames: number; bytes: number };
  /** Committed frames in the file. */
  frames(): number;
  /** The offset where the committed frames end — a compaction's temp must catch up from here. */
  committedBytes(): number;
  /** The journal's file identity (a compaction replaces it, changing both fields). */
  identity(): FileIdentity | undefined;
  /** Bumps whenever the tracked view changes, so an async reader can tell it was overtaken. */
  epoch(): number;
}
