/**
 * The person's STOP on the execution path: one `finish.user_stop` span from the press until the run and every sub-agent of its
 * tree have settled — the stop latency a before/after comparison reads. A stop that does not settle within
 * {@link STOP_SETTLE_LIMIT_MS} is recorded `failed`: something kept working after the person said stop.
 *
 * No `vscode` import: tested directly (`stopLatency.test.ts`).
 */

import { recordWorkflowSpan, type WorkflowScope, type WorkflowSink } from "@builderforce/agent-run";
import { HOST_ENTRY_POINT } from "./runExecutor";

/** Past this, a Stop that has not settled is a leak, and the span says so. */
export const STOP_SETTLE_LIMIT_MS = 120_000;

export interface StopLatencyPorts {
  /** Is the key's run, or any live sub-agent below it, still working? */
  busy(key: number): boolean;
  /** Where the key's spans go (`runWorkflowSink`). */
  sink(key: number): WorkflowSink;
  limitMs?: number;
  now?: () => number;
}

export interface StopLatency {
  /** The run a key is running now, so the stop span joins its execution path. */
  noteRun(key: number, runId: string): void;
  /** The person pressed Stop on `key`: measure until it and its tree settle. A key with nothing working records nothing. */
  stopped(key: number): void;
  /** Something settled (a run ended, a child reported): close every Stop whose tree is now quiet. */
  changed(): void;
  dispose(): void;
}

interface Watch {
  startedAt: number;
  runId?: string;
  timer: ReturnType<typeof setTimeout>;
}

export function createStopLatency(ports: StopLatencyPorts): StopLatency {
  const now = ports.now ?? Date.now;
  const runIds = new Map<number, string>();
  /** The keys a Stop is being measured for (a second press is the same stop). */
  const watching = new Map<number, Watch>();
  const record = (key: number, status: "completed" | "failed"): void => {
    const w = watching.get(key);
    if (!w) return;
    clearTimeout(w.timer);
    watching.delete(key);
    const scope: WorkflowScope = { ...(w.runId ? { runId: w.runId } : {}), entryPoint: HOST_ENTRY_POINT, step: 0, operation: "user_stop" };
    recordWorkflowSpan(ports.sink(key), scope, "finish", w.startedAt, status, now);
  };
  return {
    noteRun: (key, runId) => void runIds.set(key, runId),
    stopped(key) {
      if (watching.has(key) || !ports.busy(key)) return;
      const runId = runIds.get(key);
      const timer = setTimeout(() => record(key, "failed"), ports.limitMs ?? STOP_SETTLE_LIMIT_MS);
      watching.set(key, { startedAt: now(), ...(runId ? { runId } : {}), timer });
    },
    changed() {
      for (const key of [...watching.keys()]) if (!ports.busy(key)) record(key, "completed");
    },
    dispose() {
      for (const w of watching.values()) clearTimeout(w.timer);
      watching.clear();
      runIds.clear();
    },
  };
}
