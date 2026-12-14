import { hostLog } from "../host/hostLog";
import { createCommitStages } from "./localFirstCommitStages";
import type { JournalStageTiming } from "./localFirstJournalTypes";
import type { DurableLocalFirstStoreOptions } from "./durableLocalFirstStoreContract";
import type { LocalFirstChange, LocalFirstListener } from "@builderforce/local-first";

/** Foreign commits are already durable. This window's grouped changes reach its observers after the fsync. */
export function createCommitObservers(report: (error: unknown) => void) {
  const listeners = new Set<LocalFirstListener>();
  let pending: (LocalFirstChange | undefined)[] | undefined;

  function notify(change?: LocalFirstChange): void {
    for (const listener of [...listeners]) {
      try {
        listener(change);
      } catch (error) {
        report(error);
      }
    }
  }

  return {
    subscribe(listener: LocalFirstListener): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    changed(change?: LocalFirstChange): void {
      if (pending) pending.push(change);
      else notify(change);
    },
    async duringBatch(commit: () => Promise<void>): Promise<void> {
      const changes: (LocalFirstChange | undefined)[] = [];
      pending = changes;
      try {
        await commit();
      } finally {
        pending = undefined;
      }
      for (const change of changes) notify(change);
    },
  };
}

/**
 * Stage timings for the first import and every commit. Off by default (zero overhead);
 * `BUILDERFORCE_LOCAL_FIRST_PERF` enables them, emitted through the host debug log.
 */
const envPerfFlag = (): boolean => {
  const value = process.env.BUILDERFORCE_LOCAL_FIRST_PERF;
  return value !== undefined && value !== "0" && value.toLowerCase() !== "false";
};

export function durableStoreObservers(options: DurableLocalFirstStoreOptions) {
  const onBackgroundError = (error: unknown): void => {
    if (options.onBackgroundError) {
      try {
        options.onBackgroundError(error);
        return;
      } catch (observerError) {
        console.warn("local-first: error reporter failed", observerError);
      }
    }
    console.warn("local-first: background write failed", error);
  };
  // Stage timings are ALWAYS collected for the commit in flight (a few `Date.now` deltas) so a SLOW commit can report
  // them (`localFirstCommitStages.ts`). They are FORWARDED to a caller's `onStageTiming`, else to the host debug log when
  // the BUILDERFORCE_LOCAL_FIRST_PERF env flag is set; with neither they are only kept for the slow-commit report.
  const forwardTiming = options.onStageTiming
    ?? (envPerfFlag()
      ? ({ stage, ms, detail }: JournalStageTiming) =>
          hostLog(`local-first perf: ${stage} ${ms}ms${detail ? ` (${detail})` : ""}`)
      : undefined);
  // A timing observer runs inside the commit (`commit.total` after the transaction published, `commit.fsync` after the
  // fsync): one that throws must never fail or un-commit a write. Its fault is reported.
  const stages = createCommitStages(forwardTiming && ((timing: JournalStageTiming) => {
    try {
      forwardTiming(timing);
    } catch (error) {
      onBackgroundError(error);
    }
  }));
  return { stages, onBackgroundError };
}
