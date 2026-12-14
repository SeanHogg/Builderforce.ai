/**
 * The person's STOP on the execution path: one `finish.user_stop` span from the press until the run and every sub-agent of its
 * tree have settled — the stop latency a before/after comparison reads. A stop that does not settle within
 * {@link STOP_SETTLE_LIMIT_MS} is recorded `failed`: something kept working after the person said stop.
 *
 * No `vscode` import: tested directly (`stopLatency.test.ts`).
 */

import { recordWorkflowSpan, type WorkflowSink } from "@builderforce/agent-run";
import { HOST_ENTRY_POINT } from "./runExecutor";

/** Past this, a Stop that has not settled is a leak, and the span says so. */
export const STOP_SETTLE_LIMIT_MS = 120_000;

export interface StopLatencyPorts {
  /** Has the key's run, and every live sub-agent below it, settled? */
  settled(key: number): boolean;
  /** Any change of the run store (a run ending, a child settling). Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Where the key's spans go (`runWorkflowSink`). */
  sink(key: number): WorkflowSink;
  limitMs?: number;
  now?: () => number;
}

export interface StopLatency {
  /** The run a key is running now, so the stop span joins its execution path. */
  noteRun(key: number, runId: string): void;
  /** The person pressed Stop on `key`: measure until it and its tree settle. A key with nothing to stop records nothing. */
  stopped(key: number): void;
  dispose(): void;
}

export function createStopLatency(ports: StopLatencyPorts): StopLatency {
  const now = ports.now ?? Date.now;
  const runIds = new Map<number, string>();
  /** The keys a Stop is being measured for (a second press is the same stop). */
  const watching = new Map<number, () => void>();
  return {
    noteRun: (key, runId) => void runIds.set(key, runId),
    stopped(key) {
      if (watching.has(key) || ports.settled(key)) return;
      const startedAt = now();
      const runId = runIds.get(key);
      const record = (status: "completed" | "failed"): void => {
        watching.get(key)?.();
        watching.delete(key);
        recordWorkflowSpan(ports.sink(key), { ...(runId ? { runId } : {}), entryPoint: HOST_ENTRY_POINT, step: 0, operation: "user_stop" }, "finish", startedAt, status, now);
      };
      const timer = setTimeout(() => record("failed"), ports.limitMs ?? STOP_SETTLE_LIMIT_MS);
      const off = ports.subscribe(() => {
        if (ports.settled(key)) record("completed");
      });
      watching.set(key, () => {
        clearTimeout(timer);
        off();
      });
    },
    dispose() {
      for (const stop of watching.values()) stop();
      watching.clear();
      runIds.clear();
    },
  };
}
