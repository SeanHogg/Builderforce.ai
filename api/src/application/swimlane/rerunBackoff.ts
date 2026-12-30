/**
 * Re-run BACKPRESSURE: the failure breaker, the lifetime ceiling and the cooldown, as one pure verdict
 * ({@link assessRerunBackoff}) over a ticket's execution rows. The dispatcher enforces it and
 * `evaluateAutoRun` reports it; this module depends on neither.
 */
import { ExecutionStatus } from '../../domain/shared/types';
import { classifyRunFailure, isPlatformFailure } from '../runtime/runFailureReasons';
import { isSubagentRun } from '../runtime/cloudChildRuns';
import type { AutoRunReason } from './autoRunReasons';

/**
 * How many consecutive UNPRODUCTIVE runs a ticket may accumulate before autonomy stops
 * auto-re-dispatching it. The originally reported failure mode: a single ticket auto-ran
 * 30+ times, every run failing (e.g. no reachable coding model → `coding_model_degraded`
 * → a backstop that loops on search and ships nothing), and nothing halted the burn.
 * Past this streak the ticket is surfaced as `run_cap_exhausted` for a human/manager
 * to intervene, instead of silently churning identical runs. A human clicking
 * "Run now" (which dispatches off `candidate`, not `canRunNow`) is the explicit escape
 * hatch — it forces a run and, on success, breaks the streak.
 *
 * The constant keeps its name (three strikes is three strikes) but the streak it bounds
 * is no longer failure-only — see {@link trailingUnproductiveStreak}.
 */
export const MAX_CONSECUTIVE_AUTORUN_FAILURES = 3;

/**
 * How many runs autonomy may EVER start on one ticket, however well they go.
 *
 * ── THE HOLE THIS CLOSES ─────────────────────────────────────────────────────────
 * Every guard above this one is keyed on a TRAILING FAILURE STREAK, and a run that
 * completes resets the streak to zero. So a ticket whose runs keep SUCCEEDING has no
 * backpressure at all: `trailingUnproductiveStreak` returns 0, the cooldown derived from
 * it returns 0, `blockedBy` is null, and the next sweep may dispatch again — every tick,
 * forever. The breaker was built for the ticket that fails repeatedly; nothing was
 * watching the ticket that succeeds repeatedly and is simply re-picked.
 *
 * Measured: 766 tickets accumulated 510,632 role dispatches between 2026-07-14 and
 * 2026-08-04. Ticket #147 alone ran 647 times — 624 of them COMPLETED — and then closed
 * as `done`; #674 ran 655 times with 639 completions; #142 ran 769 times before being
 * cancelled. The breaker never tripped on any of them, correctly by its own definition,
 * because they were not failing. 49 tickets (6% of the 788 that ever ran) hold 18,294 of
 * the 31,362 runs on record.
 *
 * ── WHY 50, AND WHY A LIFETIME COUNT ─────────────────────────────────────────────
 * From that same population, 91% of tickets finish inside 49 runs, so this cannot fire on
 * work that is progressing normally — it is a ceiling on pathology, not a budget. A
 * lifetime count rather than a rate is deliberate: the loop ran at only ~28 runs/day, low
 * enough that any per-hour rate limit permissive enough to be safe would have let it run
 * indefinitely. What is abnormal is the TOTAL, not the tempo.
 *
 * This is defence in depth. The root cause, found 2026-10-10 from the 2026-09-16 burst
 * (ticket #2180), was not a slot re-opening at all: `pickManagedProducer`'s fallback
 * tiers re-picked a role whose slot was already COMPLETED, behind a reviewer verdict
 * taken before any work existed (fixed in `managedLaneRoles.ts` and
 * `laneRequirementGate.ts`). The ceiling stays because any future re-pick path can
 * only spend runs THROUGH this choke point, so bounding it here bounds the damage
 * regardless of the cause. It reports as
 * `run_cap_exhausted`, the existing "autonomy has stopped, a human may override" verdict,
 * because that is exactly what it means; a human "Run now" (`force`) still dispatches.
 */
export const MAX_AUTONOMOUS_RUNS_PER_TASK = 50;

/** A finished run, as far as the breaker cares. */
export interface RunOutcomeRow {
  status: string;
  errorMessage?: string | null;
  /** `executions.produced` (0385): did the run leave anything behind? `null`/absent =
   *  not judged, which BREAKS the streak — see {@link trailingUnproductiveStreak}. */
  produced?: boolean | null;
}

/**
 * Count the ticket's most-recent consecutive runs that ACCOMPLISHED NOTHING. `execs` is
 * newest-first (ExecutionRepository.findByTask orders createdAt DESC). Stops at the first
 * run that did produce something — so the breaker only trips on an unbroken streak of
 * fruitless runs and clears the moment one run ships.
 *
 * ── WHY THIS IS NO LONGER "FAILED" ───────────────────────────────────────────────
 * It counted `status === 'failed'` and nothing else, which made FAILURE the executor's
 * only stopping condition. A run that COMPLETED and shipped nothing reset the streak to
 * zero and owed no cooldown, so the ticket was re-dispatched on the very next five-minute
 * tick — forever. Measured on project 11, 2026-07-29: **5,931 runs completed and 10
 * failed in one day, against 3 finished tickets and 2 merged PRs**; one agent alone
 * accounted for **5,796 runs and 0 finished tickets**. The breaker was sitting right
 * there and never armed once, because nothing ever failed.
 *
 * The same burn is why 371 tickets on that board had NEVER run: the tenant's
 * 25-dispatches-per-tick ceiling was ~80% consumed all day by re-runs of tickets that had
 * already run and produced nothing, so a never-started ticket could not win a slot.
 *
 * A run now counts toward the streak when it is:
 *   • FAILED — as before; a failure produces nothing by definition; or
 *   • terminal and explicitly judged to have produced nothing (`produced === false`).
 *
 * NULL / absent `produced` BREAKS the streak, exactly as a `completed` did before. That
 * is load-bearing, not laziness: every pre-0385 row is unjudged, as is every dispatch
 * surface that does not route through `finalizeCloudRun`. Treating unknown as
 * unproductive would halt autonomy across every board on the deploy that shipped it.
 *
 * PLATFORM FAILURES ARE SKIPPED, not counted and not treated as a break: deploy
 * evictions, lost workers, provider capacity and scheduler failures say nothing about
 * whether this ticket can succeed. The platform's shared failure taxonomy owns that
 * distinction; keeping a second, narrower regex here is how a "new version rollout:
 * 143" interrupted three healthy runs and parked their tickets behind a human breaker.
 * Skipping rather than breaking is conservative: genuine no-op failures either side of
 * an infrastructure interruption still form one streak.
 *
 * Pure — unit-tested directly.
 */
export function trailingUnproductiveStreak(execs: ReadonlyArray<RunOutcomeRow>): number {
  let n = 0;
  for (const e of execs) {
    if (e.status === ExecutionStatus.FAILED) {
      if (isPlatformFailure(classifyRunFailure(e.errorMessage))) continue;
      n += 1;
      continue;
    }
    // A finished run the platform JUDGED to have shipped nothing. `produced === false`
    // only — `null`/`undefined` is "not judged" and breaks the streak.
    if (e.status === ExecutionStatus.COMPLETED && e.produced === false) {
      n += 1;
      continue;
    }
    break;
  }
  return n;
}

/**
 * Per-ticket re-run cooldown — the backpressure between the 3-strike circuit
 * breaker and "no backpressure at all".
 *
 * Before this, a ticket whose run failed could be re-dispatched on the very next
 * 5-minute sweep tick: the ONLY guards were {@link MAX_CONSECUTIVE_AUTORUN_FAILURES}
 * (which allows 3 back-to-back failing runs first) and a per-tenant per-tick
 * dispatch ceiling. Two failing runs a few seconds apart burn tokens for nothing —
 * a transient cause (rate limit, provider blip, a locked branch) needs wall-clock
 * time to clear, not an instant retry.
 *
 * So each consecutive failure doubles the wait before the NEXT autonomous attempt:
 * BASE, 2×BASE, 4×BASE … capped at {@link AUTORUN_COOLDOWN_MAX_MS}. Deliberately
 * short relative to the breaker (which halts the ticket entirely at 3 strikes) —
 * this is a pause, not a stop. A human clicking "Run now" dispatches off `candidate`
 * rather than `canRunNow`, so it is never subject to the cooldown, exactly like the
 * breaker.
 */
export const AUTORUN_COOLDOWN_BASE_MS = 5 * 60_000;  // 5 min after the 1st failure
export const AUTORUN_COOLDOWN_MAX_MS = 60 * 60_000;  // never back off more than an hour

/** Cooldown window owed after `consecutiveFailures` back-to-back failed runs. 0 for
 *  a ticket with no trailing failure (the common case — no backoff at all). Pure. */
export function autoRunCooldownMs(consecutiveFailures: number): number {
  if (consecutiveFailures <= 0) return 0;
  const scaled = AUTORUN_COOLDOWN_BASE_MS * 2 ** (consecutiveFailures - 1);
  return Math.min(scaled, AUTORUN_COOLDOWN_MAX_MS);
}

/** The end of a run, for cooldown math: when it finished, else its last update. */
export interface ExecTiming extends RunOutcomeRow {
  /** Read only to set a cloud sub-agent's run aside — it is a slice of its parent's run. */
  payload?: string | null;
  completedAt?: Date | null;
  updatedAt?: Date | null;
  createdAt?: Date | null;
}

/** Retry backoff is broader than the ticket breaker. Infrastructure failures must not
 * blame/park the ticket, but immediately hammering a rate-limited provider or restarting
 * a lost worker every tick is still a retry storm. Count every failed run for cooldown
 * strength while keeping {@link trailingUnproductiveStreak} ticket-fault-only. */
function trailingRetryStreak(execs: ReadonlyArray<RunOutcomeRow>): number {
  let n = 0;
  for (const e of execs) {
    if (e.status === ExecutionStatus.FAILED
      || (e.status === ExecutionStatus.COMPLETED && e.produced === false)) {
      n += 1;
      continue;
    }
    break;
  }
  return n;
}

/**
 * How much of the per-ticket cooldown is still owed, from the SAME newest-first
 * execution list the breaker counts (`ExecutionRepository.findByTask` orders
 * createdAt DESC) — no second query, no N+1. Returns 0 when the ticket has no
 * trailing failure or the window has already elapsed.
 */
export function autoRunCooldownRemainingMs(execs: ReadonlyArray<ExecTiming>, nowMs: number): number {
  const streak = trailingRetryStreak(execs);
  if (streak === 0) return 0;
  // Back off from the newest retryable terminal event, including infrastructure
  // failures. They do not spend breaker strikes, but their subsystem still needs time
  // to recover before another run is useful.
  const lastFailure = execs.find((e) => e.status === ExecutionStatus.FAILED
    || (e.status === ExecutionStatus.COMPLETED && e.produced === false));
  const endedAt = lastFailure?.completedAt ?? lastFailure?.updatedAt ?? lastFailure?.createdAt ?? null;
  if (!endedAt) return 0; // untimestamped row — never block on missing data
  const elapsed = nowMs - endedAt.getTime();
  if (!Number.isFinite(elapsed)) return 0;
  const remaining = autoRunCooldownMs(streak) - elapsed;
  return remaining > 0 ? remaining : 0;
}

/**
 * The re-dispatch backpressure verdict for a ticket: its trailing failure streak, the
 * cooldown still owed, and whether AUTONOMY may dispatch right now.
 *
 * ── WHY THIS IS ITS OWN PRIMITIVE ────────────────────────────────────────────────
 * The breaker and the cooldown used to be reachable only from inside
 * {@link evaluateTaskAutoRun}, which ONLY the lane trigger calls. Every other
 * dispatcher — the lane requirement gate's reviewer/producer runs, the AI Manager's
 * sign-off requests, the validator / security / incident dispatchers, the CI auto-fix
 * loop — calls `dispatchCloudRunForTask` directly and therefore inherited no
 * backpressure at all. Measured consequence on task 467: 134 runs, every one dying on
 * the same cloud-run-cap message, on a five-minute cadence, with a three-strike
 * breaker sitting right there unable to see them.
 *
 * So the verdict is extracted here and applied at the ONE dispatch choke point
 * (`dispatchCloudRunForTask`), with this evaluator consuming the SAME function. Both
 * callers therefore cannot disagree about whether a ticket is in backoff, and a new
 * dispatch path cannot opt out of the breaker by construction — it would have to
 * bypass the dispatcher itself.
 *
 * PURE — `execs` is newest-first (`ExecutionRepository.findByTask` orders createdAt
 * DESC) and `nowMs` is injected, so every branch is unit-tested without a clock.
 */
export interface RerunBackoff {
  consecutiveFailures: number;
  cooldownRemainingMs: number;
  /** The reason autonomy must NOT dispatch, or null when it may. A human "Run now"
   *  ignores this — an explicit click is the override, exactly as before. */
  blockedBy: Extract<AutoRunReason, 'run_cap_exhausted' | 'cooldown_active'> | null;
}

export function assessRerunBackoff(allExecs: readonly ExecTiming[], nowMs: number): RerunBackoff {
  // A delegated fan-out is ONE run on the ticket: its children neither add to the
  // lifetime cap nor count as strikes (the parent's own outcome does).
  const execs = allExecs.filter((e) => !isSubagentRun(e.payload));
  const consecutiveFailures = trailingUnproductiveStreak(execs);
  const cooldownRemainingMs = autoRunCooldownRemainingMs(execs, nowMs);
  // Ceiling first, then breaker, then cooldown — strongest reason wins, and this is the
  // only one of the three that NOTHING clears on its own: a streak breaks on the next
  // productive run and a cooldown expires with time, but a lifetime count only grows.
  // It is also the only one that can see a ticket whose runs all SUCCEED.
  const blockedBy = execs.length >= MAX_AUTONOMOUS_RUNS_PER_TASK
    ? 'run_cap_exhausted' as const
    : consecutiveFailures >= MAX_CONSECUTIVE_AUTORUN_FAILURES
      ? 'run_cap_exhausted' as const
      : cooldownRemainingMs > 0 ? 'cooldown_active' as const : null;
  return { consecutiveFailures, cooldownRemainingMs, blockedBy };
}
