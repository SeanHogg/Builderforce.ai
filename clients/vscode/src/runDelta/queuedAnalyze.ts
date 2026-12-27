/**
 * The L3 analyzers of a session delta, run through THE L3 gate (`knowledge/l3Tasks.ts` `queueL3Task`, the `L3Scheduler.queue`
 * seam): serialized per repository root and yielding to typing, exactly as a run's phase 2 is, but AWAITED.
 *
 * The caller's `signal` (the session's budget) stops the wait at once: a task still queued is then abandoned (it settles as a
 * no-op when the gate reaches it). A gate that stops a running task for typing (its own signal aborts, ours does not) requeues
 * it and calls `run` again, so that run is not the answer.
 */

import type { ConsolidationIntent } from "@builderforce/agent-tools/run-delta";
import type { L3MeasureDeps } from "./analyzers/l3Phase";
import type { L3Scheduler } from "./deltaHostSources";

export function queuedAnalyze(l3: Pick<L3Scheduler, "analyze" | "queue">, intent?: ConsolidationIntent): L3MeasureDeps["analyze"] {
  return (root, prepared, signal) => new Promise((resolve, reject) => {
    let settled = false;
    const finish = (settle: () => void): void => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      settle();
    };
    const onAbort = (): void => finish(() => reject(new Error("session_delta_aborted")));
    if (signal.aborted) return onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    l3.queue(root, async (gate) => {
      if (settled) return;
      try {
        const out = await l3.analyze(root, prepared, AbortSignal.any([signal, gate]), ...(intent ? [intent] : []));
        if (gate.aborted && !signal.aborted) return; // the gate yielded to typing: it will run this task again
        finish(() => resolve(out));
      } catch (error) {
        finish(() => reject(error));
      }
    });
  });
}
