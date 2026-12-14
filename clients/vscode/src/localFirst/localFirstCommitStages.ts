/**
 * The stage timings of the commit in flight, collected cheaply (the stages are `Date.now` deltas the store and the
 * journal io already emit) so a SLOW commit can say where its time went: lock wait, refresh / catch-up (and whether it
 * reloaded the journal), serialize, write, fsync. Always on; the caller's own `onStageTiming` still receives each
 * stage. No `vscode` import.
 *
 * EVERY STAGE MEASURES ONLY ITS OWN SPAN. A stage that wraps work which itself emits stages (`commit.refresh` wraps a
 * reload's `import.load`; `import.open` wraps the promotion's `commit.write`) is run through `timed`, which subtracts the
 * time those inner stages already accounted for, so the stages of one commit add up to its wall time, never past it.
 */

import type { JournalStageTiming } from "./localFirstJournalTypes";

/** Most stages one commit keeps: a runaway emitter must not grow the line. */
const MAX_STAGES = 24;

export interface CommitStages {
  /** The sink to hand to the store and the journal io. */
  readonly sink: (timing: JournalStageTiming) => void;
  /** A new commit starts: forget the last one's stages. */
  begin(): void;
  /** `commit.lock 3ms, commit.refresh 812ms, import.load 790ms (157000000 bytes), ...` */
  summary(): string;
  /**
   * Run `work` and emit `stage` for the time it took MINUS the stages emitted while it ran (they are the inner spans'
   * own). `detailOf` names the result (`812 bytes`); it is not asked when `work` throws, but the stage is still emitted.
   */
  timed<T>(stage: string, work: () => Promise<T>, detailOf?: (result: T) => string | undefined): Promise<T>;
}

export function createCommitStages(forward?: (timing: JournalStageTiming) => void): CommitStages {
  let stages: JournalStageTiming[] = [];
  /** Milliseconds every emitted stage has accounted for, ever: a span's own time is its wall time less what grew inside it. */
  let accounted = 0;
  const sink = (timing: JournalStageTiming): void => {
    accounted += timing.ms;
    if (stages.length < MAX_STAGES) stages.push(timing);
    forward?.(timing);
  };
  return {
    sink,
    begin() {
      stages = [];
    },
    summary() {
      return stages.map(({ stage, ms, detail }) => `${stage} ${ms}ms${detail ? ` (${detail})` : ""}`).join(", ");
    },
    async timed<T>(stage: string, work: () => Promise<T>, detailOf?: (result: T) => string | undefined): Promise<T> {
      const accountedBefore = accounted;
      const started = Date.now();
      let result!: T;
      let succeeded = false;
      try {
        result = await work();
        succeeded = true;
        return result;
      } finally {
        const own = Math.max(0, Date.now() - started - (accounted - accountedBefore));
        const detail = succeeded ? detailOf?.(result) : undefined;
        sink({ stage, ms: own, ...(detail ? { detail } : {}) });
      }
    },
  };
}
