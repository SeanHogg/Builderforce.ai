/**
 * The ONE guard every root plan walk passes through (`knowledgeService.reviewRoot`: the indexer's reconcile, the startup workspace
 * scan and the composer scan all plan through it), so no entry point can bypass it:
 *
 *   admission  — the host heap gate refuses the walk (`HostMemoryLow`) before anything is read, for every caller;
 *   sentinel   — a persisted "a plan is walking" mark, written BEFORE the walk and cleared when it settles. A host that died
 *                inside a walk (Chromium OOM) leaves it behind; the next BACKGROUND plan sees it, clears it and is skipped once
 *                (logged), so a restart does not walk the same 60k files straight back into the same crash. A person's own plan
 *                is never skipped. A mark of another live process (a second window planning) is not an interruption.
 */

/** Where the mark lives (a root's folder knowledge meta; an empty value is "none"). */
export interface PlanSentinelStore {
  get(): string | undefined;
  set(value: string): void;
}

export class PlanInterrupted extends Error {
  readonly code = "plan_interrupted";
  constructor(readonly previous: string) {
    super(`the previous plan walk did not finish (${previous}); skipping this automatic plan once`);
    this.name = "PlanInterrupted";
  }
}

export interface PlanGuardDeps {
  sentinel: PlanSentinelStore;
  /** What a plan is single-flight over: the root (its folder path). Absent ⇒ one shared slot. */
  key?: string;
  /** Throws when the host has no heap for `op` (`assertHostMemoryResampled`). */
  admit: (op: string) => Promise<void>;
  log: (message: string) => void;
  pid?: number;
  isAlive?: (pid: number) => boolean;
  now?: () => number;
}

const processAlive = (pid: number): boolean => {
  try { process.kill(pid, 0); return true; } catch { return false; }
};

/** The plan walking now, per root key: a second call JOINS it (one walk, one heap), it never queues another. */
const inFlight = new Map<string, Promise<unknown>>();

/**
 * Runs `walk` for `op` behind the admission and the sentinel; `automatic` plans are skipped once after an interrupted one.
 * Single-flight per `deps.key` (a root) in this process: while a plan of that key is walking, every further call returns the SAME
 * promise (the same result, or the same rejection), so two concurrent plans never double the heap. The entry is cleared when the
 * plan settles, however it settles.
 */
export function guardedPlan<T>(deps: PlanGuardDeps, op: string, automatic: boolean, walk: () => Promise<T>): Promise<T> {
  const key = deps.key ?? "";
  const running = inFlight.get(key);
  if (running) return running as Promise<T>;
  const run: Promise<T> = runGuardedPlan(deps, op, automatic, walk).finally(() => {
    if (inFlight.get(key) === run) inFlight.delete(key);
  });
  inFlight.set(key, run);
  return run;
}

async function runGuardedPlan<T>(deps: PlanGuardDeps, op: string, automatic: boolean, walk: () => Promise<T>): Promise<T> {
  const { sentinel, log } = deps;
  const pid = deps.pid ?? process.pid;
  const alive = deps.isAlive ?? processAlive;
  await deps.admit(op);
  const previous = sentinel.get();
  if (previous) {
    const owner = Number(previous.split(":")[0]);
    // Another live process is mid-walk, or this one is (a concurrent plan): not an interruption.
    if (owner !== pid && !alive(owner)) {
      sentinel.set("");
      log(`[knowledge] ${op}: the previous host died during a plan (${previous})${automatic ? "; this automatic plan is skipped once" : "; planning anyway (asked for)"}`);
      if (automatic) throw new PlanInterrupted(previous);
    }
  }
  sentinel.set(`${pid}:${(deps.now ?? Date.now)()}:${op}`);
  try {
    return await walk();
  } finally {
    sentinel.set("");
  }
}
