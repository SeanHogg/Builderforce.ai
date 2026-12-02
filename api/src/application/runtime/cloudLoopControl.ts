/**
 * Cooperative loop control for the SERVER-SIDE cloud agent surfaces — the two
 * things a bounded, session-less loop must do BETWEEN iterations so a human still
 * has the wheel while it runs:
 *
 *   • {@link drainSteers} — drain the execution's pending user steers so a follow-up
 *     posted mid-run actually changes course instead of silently no-opping
 *     (GAP-S5). It records the `steer.applied` timeline event and mirrors the turn
 *     onto the live execution stream, exactly once per steer; the agent's steering
 *     port hands the drained text to the model.
 *   • {@link startCancelWatcher} — a background poll of the (cross-isolate) cancel
 *     source that aborts the in-flight provider fetch the instant the run is
 *     cancelled, PLUS the between-iteration {@link CooperativeCancel.check} that
 *     stops the loop before it issues the next paid call (GAP-S6).
 *
 * Why a primitive rather than inline code: the cloud run (`openRun` → `runAgent` via the cloud
 * adapter, one step per CloudRunnerDO tick) is the ONLY loop; the container is a sandbox that
 * executes tools and merely reports events back through `/internal/container-op`, so it has no
 * iteration of its own. "What a cloud run does between two turns" therefore has ONE implementation
 * (THESE functions) and one set of tests.
 *
 * Everything here is best-effort on telemetry (it can never break a run) but is
 * exact about the two contracts that matter: a steer is delivered exactly once,
 * and a cancelled run does not issue another paid call.
 */
import { pullPendingSteering } from './executionSteering';
import { recordCloudToolEvent } from './cloudToolEvents';
import { notifyExecutionSubscribers } from './executionEvents';
import type { Db } from '../../infrastructure/database/connection';

/**
 * Drain this execution's pending user steers, record each on the timeline and mirror it onto the live stream.
 * The caller (the agent's steering port, `cloudAdapterPorts.pendingSteering`) owns putting them in front of the model.
 *
 * A steer is delivered exactly once because draining stamps it consumed (`consumed_at`, by {@link pullPendingSteering}) —
 * that, not a comparison against the transcript, is the dedupe: two identical steers are two steers.
 *
 * Returns the steers that were drained (in the order the user sent them) — empty
 * when there were none, which is the overwhelmingly common case and costs one
 * indexed read.
 */
export async function drainSteers(
  db: Db,
  args: {
    tenantId: number;
    cloudAgentRef?: string;
    executionId: number;
    /** Loop step index, for the timeline event detail. */
    step?: number;
  },
): Promise<string[]> {
  const steers = await pullPendingSteering(db, args.tenantId, args.executionId);
  if (steers.length === 0) return [];

  const ts = new Date().toISOString();
  for (const steer of steers) {
    await recordCloudToolEvent(db, {
      tenantId: args.tenantId,
      cloudAgentRef: args.cloudAgentRef,
      executionId: args.executionId,
      toolName: 'steer.applied',
      category: 'message',
      detail: args.step != null ? { step: args.step, text: steer } : { text: steer },
      result: steer, resultCap: 280,
    });
    notifyExecutionSubscribers(args.executionId, {
      type: 'message',
      executionId: args.executionId,
      role: 'user',
      text: steer,
      ts,
    });
  }
  return steers;
}

/** Default poll interval of the background cancel watcher. */
export const CANCEL_POLL_MS = 2000;

/**
 * A running loop's cancellation channel: an {@link AbortController} wired to a
 * background poll of the authoritative (cross-isolate) execution status, plus the
 * between-iteration check.
 */
export interface CooperativeCancel {
  /** Signal to thread into every provider fetch, so a cancel interrupts mid-call. */
  readonly controller: AbortController;
  /** True once cancellation has been observed by the watcher or by `check()`. */
  cancelled(): boolean;
  /**
   * Between-iteration guard: returns true when the loop must STOP before issuing
   * the next (paid) call. Re-reads the cancel source unless cancellation is already
   * known, and aborts the controller on the first observation.
   */
  check(): Promise<boolean>;
  /** Stop the background watcher. Idempotent; call on every terminal path. */
  stop(): void;
}

/**
 * Start the cooperative cancel channel for one loop.
 *
 * Two layers, both needed: the background poll aborts an in-flight completion the
 * instant the row flips to CANCELLED (so token spend stops mid-call rather than at
 * the end of the current step), and `check()` covers the gap BETWEEN steps (so a
 * cancel that lands while a tool is running never buys another turn). Together they
 * make cancel a true interrupt on a surface that has no live session to interrupt.
 */
export function startCancelWatcher(
  isCancelled: () => Promise<boolean>,
  opts?: { intervalMs?: number; sleep?: (ms: number) => Promise<void> },
): CooperativeCancel {
  const controller = new AbortController();
  const intervalMs = opts?.intervalMs ?? CANCEL_POLL_MS;
  const sleep = opts?.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let observed = false;
  let stopped = false;

  const observe = (): void => {
    observed = true;
    if (!controller.signal.aborted) controller.abort();
  };

  // Fire-and-forget: the loop never awaits the watcher, it only reads `cancelled()`.
  void (async () => {
    while (!stopped && !observed) {
      await sleep(intervalMs);
      if (stopped || observed) break;
      let hit = false;
      try {
        hit = await isCancelled();
      } catch {
        // A transient read failure must not cancel a healthy run — try again next tick.
        hit = false;
      }
      if (hit) observe();
    }
  })();

  return {
    controller,
    cancelled: () => observed || controller.signal.aborted,
    async check(): Promise<boolean> {
      if (observed || controller.signal.aborted) {
        observe();
        return true;
      }
      let hit = false;
      try {
        hit = await isCancelled();
      } catch {
        hit = false;
      }
      if (hit) observe();
      return hit;
    },
    stop(): void {
      stopped = true;
    },
  };
}

// The terminal reason a cooperatively-cancelled run is closed out with is the agent's: `RUN_CANCELLED_REASON` (`@builderforce/agent-run`).
