/**
 * The stage timings of the commit in flight, collected cheaply (the stages are `Date.now` deltas the store and the
 * journal io already emit) so a SLOW commit can say where its time went: lock wait, refresh / catch-up (and whether it
 * reloaded the journal), serialize, write, fsync. Always on; the caller's own `onStageTiming` still receives each
 * stage. No `vscode` import.
 */

import type { JournalStageTiming } from "./localFirstJournalIo";

/** Most stages one commit keeps: a runaway emitter must not grow the line. */
const MAX_STAGES = 24;

export interface CommitStages {
  /** The sink to hand to the store and the journal io. */
  readonly sink: (timing: JournalStageTiming) => void;
  /** A new commit starts: forget the last one's stages. */
  begin(): void;
  /** `commit.lock 3ms, commit.refresh 812ms, import.load 790ms (157000000 bytes), ...` */
  summary(): string;
}

export function createCommitStages(forward?: (timing: JournalStageTiming) => void): CommitStages {
  let stages: JournalStageTiming[] = [];
  return {
    sink(timing) {
      if (stages.length < MAX_STAGES) stages.push(timing);
      forward?.(timing);
    },
    begin() {
      stages = [];
    },
    summary() {
      return stages.map(({ stage, ms, detail }) => `${stage} ${ms}ms${detail ? ` (${detail})` : ""}`).join(", ");
    },
  };
}
