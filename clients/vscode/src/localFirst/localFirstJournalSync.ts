/**
 * How the durable store's MEMORY follows the journal file (split from `durableLocalFirstStore.ts`): adopting a whole
 * loaded journal, applying another window's tail, and the catch-up a commit makes under the lock before it writes on top.
 * The lock-free READ side of the same catch-up lives with the lane state it must respect (`localFirstCommitLane.ts`).
 * No `vscode` import.
 */

import {
  EMPTY_LOCAL_FIRST_SNAPSHOT,
  resetDeltaOf,
  type LocalFirstSnapshot,
  type MemoryLocalFirstStore,
} from "@builderforce/local-first";
import type { CommitStages } from "./localFirstCommitStages";
import { yieldToEventLoop } from "./localFirstEventLoop";
import type { LoadedJournal, NodeJournalIo, TailRead } from "./localFirstJournalTypes";
import type { PartitionedStorage } from "./localFirstPartitionedStorage";

export interface JournalSyncPorts {
  io: NodeJournalIo;
  memory: MemoryLocalFirstStore;
  partitioned: PartitionedStorage | undefined;
  stages: CommitStages;
  /** While true the store's listeners hear nothing: an open that replaces the state is not a change anyone waits on. */
  setQuiet(quiet: boolean): void;
  /** A damaged journal found under the lock: set aside and rebuilt (`durableLocalFirstRecovery.ts`). */
  rebuildCorrupt(loaded: LoadedJournal, held?: LocalFirstSnapshot): Promise<void>;
}

export interface JournalSync {
  /** Adopt a loaded journal as the store's state. `silent` for the open, which nobody is waiting on. */
  adopt(loaded: LoadedJournal, silent: boolean): void;
  replaceMemory(snapshot: LocalFirstSnapshot, silent: boolean): void;
  applyTail(read: Extract<TailRead, { kind: "deltas" }>): void;
  /**
   * Under the lock: another window committed since this process last saw the journal, so
   * catch up before committing on top of it — its new frames, or a reload if it compacted.
   */
  refreshForCommit(): Promise<void>;
}

export function createJournalSync(ports: JournalSyncPorts): JournalSync {
  const { io, memory, partitioned, stages } = ports;

  const replaceMemory = (snapshot: LocalFirstSnapshot, silent: boolean): void => {
    const rebuildStart = Date.now();
    ports.setQuiet(silent);
    partitioned?.pointers.seed(snapshot.partitionPointers);
    try {
      memory.applyDelta(resetDeltaOf(snapshot));
    } finally {
      ports.setQuiet(false);
    }
    stages.sink({ stage: "import.rebuild", ms: Date.now() - rebuildStart });
  };

  const adopt = (loaded: LoadedJournal, silent: boolean): void => {
    io.adopt(loaded);
    partitioned?.adopted(loaded);
    partitioned?.observeLoaded();
    if (silent && loaded.state) memory.adoptInitialState(loaded.state);
    else replaceMemory(loaded.latest ?? EMPTY_LOCAL_FIRST_SNAPSHOT, silent);
  };

  const applyTail = (read: Extract<TailRead, { kind: "deltas" }>): void => {
    for (const delta of read.deltas) {
      memory.applyDelta(delta);
      partitioned?.pointers.apply(delta);
      partitioned?.observe(delta); // an older build's write can bring rows of a declared type into main
    }
    io.advance(read);
  };

  const refreshForCommit = async (): Promise<void> => {
    const read = await io.readTail();
    if (read.kind === "deltas") applyTail(read);
    else if (read.kind === "reload") {
      const loaded = await io.load(yieldToEventLoop);
      if (loaded.corrupt) await ports.rebuildCorrupt(loaded, io.frames() > 0 ? memory.view() : undefined); // only state this window really tracked
      else adopt(loaded, false); // rows of a partitioned type another window's fold left in main move in `exclusive`
    }
  };

  return { adopt, replaceMemory, applyTail, refreshForCommit };
}
