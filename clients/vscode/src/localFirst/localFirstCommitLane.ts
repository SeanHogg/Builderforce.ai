/**
 * The durable store's commit LANE (split from `durableLocalFirstStore.ts`): the serial queue every write and every
 * compaction runs on, the cross-window lock a job holds (`exclusive`), and the lock-free read side that must stay out
 * of a commit's way.
 *
 *   - `serialized` — one job at a time in this window;
 *   - `exclusive`  — as the lock holder, caught up with the journal, promotion run, lock-free readers held off;
 *   - `refreshForRead` — a reader sees another window's commits too. It never waits on a running commit's WORK, never
 *     truncates, and discards what it read if a commit started or landed (or another read overtook it) meanwhile — the
 *     commit's own refresh is the authoritative one, so a read that discarded waits for that refresh (`catchingUp`)
 *     rather than return state that predates a commit another window already finished.
 *
 * No `vscode` import.
 */

import nodeFs from "node:fs";
import type { CommitStages } from "./localFirstCommitStages";
import { yieldToEventLoop } from "./localFirstEventLoop";
import type { NodeJournalIo } from "./localFirstJournalTypes";
import type { JournalSync } from "./localFirstJournalSync";
import type { LocalFirstFileLock } from "./localFirstLock";

const fs = nodeFs.promises;

export interface CommitLanePorts {
  directory: string;
  lock: LocalFirstFileLock;
  io: NodeJournalIo;
  stages: CommitStages;
  sync: JournalSync;
  /** Never call it while holding the lock: an import takes it. */
  ensureOpen(): Promise<void>;
  /** A partitioned store moves rows of a declared type out of main right after every refresh (`localFirstPromotionGuard.ts`). */
  promoteAfterRefresh?(): Promise<void>;
}

export interface CommitLane {
  serialized<T>(work: () => Promise<T>): Promise<T>;
  /** Run `work` as the lock holder, with lock-free readers held off. */
  exclusive<T>(work: () => Promise<T>): Promise<T>;
  refreshForRead(): Promise<void>;
  /** The queue's current end: `flush` waits until it stops moving. */
  settled(): Promise<unknown>;
}

export function createCommitLane(ports: CommitLanePorts): CommitLane {
  const { io, lock, stages, sync } = ports;
  let tail: Promise<unknown> = Promise.resolve();
  let inTransaction = false;
  /** Set while a commit (or compaction) holding the lock catches up; readers wait for it. `mergeLegacyWrites` also
   *  catches up under the lock unpublished: safe only as every read awaits `ensureOpen`, so it must stay inside the open. */
  let catchingUp: Promise<void> | undefined;
  let commitGeneration = 0;

  const serialized = <T,>(work: () => Promise<T>): Promise<T> => {
    const run = tail.then(work);
    tail = run.then(() => undefined, () => undefined);
    return run;
  };

  const exclusive = async <T,>(work: () => Promise<T>): Promise<T> => {
    await ports.ensureOpen();
    await fs.mkdir(ports.directory, { recursive: true });
    const lockStart = Date.now();
    await lock.acquire();
    stages.sink({ stage: "commit.lock", ms: Date.now() - lockStart });
    inTransaction = true;
    commitGeneration += 1;
    let caughtUp!: () => void;
    catchingUp = new Promise<void>((resolve) => { caughtUp = resolve; });
    try {
      try {
        await stages.timed("commit.refresh", () => sync.refreshForCommit());
      } finally {
        catchingUp = undefined;
        caughtUp();
      }
      // After EVERY refresh (a tail brings an older build's rows of a declared type as surely as a reload does).
      if (ports.promoteAfterRefresh) await stages.timed("commit.promote", ports.promoteAfterRefresh);
      return await work();
    } finally {
      inTransaction = false;
      await lock.release();
    }
  };

  const readTailIfIdle = async (): Promise<void> => {
    await ports.ensureOpen();
    if (inTransaction) return;
    const generation = commitGeneration;
    const epoch = io.epoch();
    const stale = (): boolean => inTransaction || generation !== commitGeneration || epoch !== io.epoch();
    const read = await io.readTail();
    if (read.kind === "unchanged" || stale()) return;
    if (read.kind === "deltas") {
      sync.applyTail(read);
      return;
    }
    const loaded = await io.load(yieldToEventLoop);
    // A damaged journal is left for the next commit (under the lock) to set aside and rebuild.
    if (stale() || loaded.corrupt) return;
    sync.adopt(loaded, false);
  };

  const refreshForRead = async (): Promise<void> => {
    await readTailIfIdle();
    const pending = catchingUp, epoch = io.epoch();
    await pending;
    if (pending && io.epoch() === epoch) await readTailIfIdle(); // catch-up threw: look once more, never loop
  };

  return { serialized, exclusive, refreshForRead, settled: () => tail };
}
