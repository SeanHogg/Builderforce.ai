/**
 * The manager report's data model: its input, the finding shape, the constants every block
 * shares and the pass projection (counters + outcome). No rendering lives here.
 */
import type {
  ManagerOverview,
  ManagerPassRecord,
  ManagerRunTask,
  StallCensusResponse,
  StallRegister,
} from '../builderforceApi';
import type { ManagerDailyDigest } from '../managerDigestClient';
import { ageMs } from './format';

/** How often the scheduled manager sweep is expected to run (api cron cadence). */
export const MANAGER_CRON_PERIOD_MS = 5 * 60_000;

/**
 * How stale `lastRunAt` may get before the SCHEDULED sweep is presumed broken for this
 * project. Six cron periods: long enough to absorb a skipped tick or a slow pass, short
 * enough that "the cron is not reaching this project" is caught the same hour.
 */
export const STALE_LAST_RUN_MS = 6 * MANAGER_CRON_PERIOD_MS;

/**
 * Mirrors the api's `STALE_RUN_TASK_MS`. A pass runs inside a Worker invocation and
 * cannot legitimately take anywhere near this long, so an open run task older than this
 * did not "take a while" — it DIED between minting its card and the finally block that
 * closes it. Kept identical to the server constant so the report and the reaper agree on
 * what "still running" means.
 */
export const STALE_RUN_TASK_MS = 30 * 60_000;

/** A decision repeated this many times is a retry loop, not a series of decisions. */
export const REPEAT_FINDING_THRESHOLD = 3;

// Row windows. The activity feed and the stall register are both unbounded in practice
// (one measured tenant carried 809 stalled tickets), so both are windowed head + tail.
export const ACTION_WINDOW_HEAD = 15;
export const ACTION_WINDOW_TAIL = 35;
export const STALL_WINDOW_HEAD = 20;
export const STALL_WINDOW_TAIL = 40;
/** Distinct triage sentences printed per cause before the rest are counted instead. */
export const MAX_CAUSE_WORDINGS = 3;

/** Everything the report needs, already gathered by the surface (pure in). */
export interface ManagerDiagnosticsInput {
  projectId: number;
  overview: ManagerOverview;
  /** The stuck register. `null` when it could not be loaded — STATED, never rendered as
   *  an empty register, which would read as "nothing is stuck". */
  stalls: StallRegister | null;
  /** The error the register load failed with, when it did. */
  stallsError?: string | null;
  /**
   * The FULL-COVERAGE stall census and the systemic findings raised from it (0373).
   *
   * The single most important thing this report gained, because the register above is
   * bounded by what deep triage has diagnosed and this is not. Without it the report
   * carried the same 5.8%-coverage sample that made eight rounds of remediation aim at
   * the wrong cohort — and, worse, presented it with no indication it was a sample.
   * `null` when it could not be loaded: STATED, never rendered as a healthy zero.
   */
  census?: StallCensusResponse | null;
  /** The error the census load failed with, when it did. */
  censusError?: string | null;
  /**
   * TODAY's THROUGHPUT — what the team and the manager actually produced, with
   * yesterday alongside it.
   *
   * Every other block in this report describes STATE (what is configured, what is
   * stuck, what is queued). None of them can distinguish a backlog that is large but
   * moving from one that has produced nothing in two days, and that distinction is the
   * first thing a reader wants. It is also the only block that makes a zero legible:
   * "0 shipped" is a quiet morning if yesterday was 1 and a dead loop if yesterday was
   * 14. `null` when it could not be loaded: STATED, never rendered as a zero, which
   * would invent the most alarming finding in the report out of a failed fetch.
   */
  digest?: ManagerDailyDigest | null;
  /** The error the digest load failed with, when it did. */
  digestError?: string | null;
}

export type FindingSeverity = 'critical' | 'warning' | 'info';

/** One named cause, ready to read. `code` is stable and greppable; `text` is the sentence. */
export interface ManagerFinding {
  severity: FindingSeverity;
  code: string;
  text: string;
}

/**
 * The counters a completed pass reports, parsed back out of its summary line.
 *
 * The server writes the summary as prose (`finalizeManagerRunTask`), so this is a
 * TOLERANT parse, not a contract: it scans for `<name> <number>` pairs in any order and
 * returns null when it recognises nothing. That degradation is safe — the raw summary is
 * printed verbatim next to the parse in every case, so a parse miss costs a derived
 * finding, never a fact.
 */
export interface PassCounters {
  scored?: number;
  ranked?: number;
  assigned?: number;
  prs?: number;
  dispatched?: number;
  audited?: number;
  flagged?: number;
  /**
   * Stages the pass SHED because it ran out of its wall-clock budget, e.g.
   * `['pr_merge', 'triage']`. Present only on a truncated pass.
   *
   * A bounded pass used to be indistinguishable from a complete one — the pass was being
   * evicted mid-PR-loop and never wrote its closing row at all, so for two weeks the
   * surface reported health nobody had verified. The server now names what it deferred
   * on the run card; this reads it back.
   */
  deferred?: string[];
}

export const COUNTER_NAMES = ['scored', 'ranked', 'assigned', 'prs', 'dispatched', 'audited'] as const;

/** Coerce an unknown jsonb field from a recorded pass summary to a number, or undefined. */
const passNum = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/**
 * Project a recorded pass onto {@link PassCounters}. PURE.
 *
 * `prs` is `prsMerged`: PR conduct left the pass for its own sweep, so the pass records only
 * what it can account for — what landed since the previous pass (read off the merge journal).
 */
export function passCountersFrom(pass: ManagerPassRecord | null | undefined): PassCounters | null {
  if (!pass) return null;
  const s = pass.summary ?? {};
  const merged = passNum(s.prsMerged);
  const out: PassCounters = {
    ...(passNum(s.scored) != null ? { scored: passNum(s.scored) } : {}),
    ...(passNum(s.ranked) != null ? { ranked: passNum(s.ranked) } : {}),
    ...(passNum(s.assigned) != null ? { assigned: passNum(s.assigned) } : {}),
    ...(merged != null ? { prs: merged } : {}),
    ...(passNum(s.dispatched) != null ? { dispatched: passNum(s.dispatched) } : {}),
    ...(passNum(s.audited) != null ? { audited: passNum(s.audited) } : {}),
    ...(passNum(s.flagged) != null ? { flagged: passNum(s.flagged) } : {}),
    ...(pass.shedStages.length ? { deferred: pass.shedStages } : {}),
  };
  return Object.keys(out).length > 0 ? out : null;
}

/** Index a project's recorded passes by the run card each closed. */
export function passesByRunTask(
  passes: readonly ManagerPassRecord[] | undefined,
): Map<number, ManagerPassRecord> {
  return new Map((passes ?? []).map((p) => [p.runTaskId, p]));
}

/** What actually happened to one "Backlog management pass" card. */
export type PassOutcome = 'running' | 'died' | 'completed' | 'ended_early';

/**
 * Classify a pass card. `died` is the load-bearing one: an open card older than the
 * server's own reap threshold is a pass whose Worker was evicted, and until something
 * reaps it the Manager surface shows a pass "In progress" that has not existed for days.
 */
export function classifyPass(task: ManagerRunTask, nowMs: number | null): PassOutcome {
  if (task.status === 'done') return 'completed';
  if (task.status === 'blocked') return 'ended_early';
  const age = ageMs(task.createdAt, nowMs);
  return age != null && age > STALE_RUN_TASK_MS ? 'died' : 'running';
}
