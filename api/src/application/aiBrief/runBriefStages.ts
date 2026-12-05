/**
 * The ONE runner of the Daily AI Brief, shared by the lazy read trigger and the operator's "Run now"
 * (docs/specs/daily-ai-brief.md, docs/specs/zero-cost-platform.md).
 *
 *   runBriefStages(deps, { subrequestBudget })      a BUDGETED loop over the stage machine: decide the next stage,
 *       check that the remaining budget covers that stage kind's estimate (`briefStageCosts.ts`), run it, count what
 *       it cost, repeat. It stops at done, at an idle wait, when the budget cannot cover the next stage, or on a
 *       failure (which throws). A low-traffic day therefore needs few reads: one read runs several cheap stages.
 *   runLeasedBriefStages(deps, now)                 the same loop behind the day lease (`BriefDayLeasePort`): the
 *       claim is one atomic Postgres statement, so a lazy read and "Run now" can never run a stage at once; the lease
 *       is released at the end of the work (success or failure) with the outcome, which drives the failure backoff.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import {
  briefDateOf,
  decideBriefStage,
  runBriefStage,
  isRunnable,
  settledResult,
  type AdvanceDeps,
  type AdvanceResult,
} from './advanceDailyBrief';
import type { BriefDayLeasePort, BriefLeaseRelease } from './briefPorts';
import { BRIEF_DECISION_READS_MAX, BRIEF_SUBREQUEST_BUDGET, stageEstimate } from './briefStageCosts';

const SOURCE = 'application/aiBrief/runBriefStages.ts';

export interface BriefStagesOptions {
  /** Subrequests this run may spend (decision reads plus stage costs). */
  subrequestBudget: number;
  now?: Date;
}

export type BriefStopReason = 'done' | 'idle' | 'budget';

export interface BriefStagesResult {
  stages: AdvanceResult[];
  /** The day needs no further call. */
  done: boolean;
  /** Subrequests counted (decision reads plus stage costs). */
  spent: number;
  stoppedBy: BriefStopReason;
  /** Not worth another call before this instant (a failed source's retry is not due yet). */
  retryAt: Date | null;
  /** The stage summaries joined on one line, ending in the day's state. */
  summary: string;
}

export async function runBriefStages(deps: AdvanceDeps, options: BriefStagesOptions): Promise<BriefStagesResult> {
  const now = options.now ?? new Date();
  const date = briefDateOf(now);
  const stages: AdvanceResult[] = [];
  let spent = 0;
  let stoppedBy: BriefStopReason = 'budget';
  let done = false;
  let retryAt: Date | null = null;

  for (;;) {
    // Room for the decision's own reads first (it cannot be skipped: it is what says which stage is next).
    if (spent + BRIEF_DECISION_READS_MAX > options.subrequestBudget) {
      stoppedBy = 'budget';
      break;
    }
    const decision = await decideBriefStage(deps, now);
    spent += decision.reads;

    if (!isRunnable(decision)) {
      const settled = settledResult(decision, date);
      stages.push(settled);
      done = settled.done;
      retryAt = settled.retryAt ?? null;
      stoppedBy = settled.done ? 'done' : 'idle';
      break;
    }

    // The budget check comes BEFORE the stage: a stage that would not fit is left for the next call.
    if (spent + stageEstimate(decision.kind) > options.subrequestBudget) {
      stoppedBy = 'budget';
      break;
    }

    const result = await runBriefStage(deps, decision, now);
    stages.push(result);
    spent += result.cost;
    if (result.done) {
      done = true;
      stoppedBy = 'done';
      break;
    }
    if (result.retryAt) {
      retryAt = result.retryAt;
      stoppedBy = 'idle';
      break;
    }
  }

  const state = done ? '[day complete]' : stoppedBy === 'budget' ? '[more stages remain]' : '[waiting to retry a source]';
  const summary = `${stages.map((stage) => stage.summary).join(' | ')} (${spent} subrequests) ${state}`.trim();
  return { stages, done, spent, stoppedBy, retryAt, summary };
}

// -- behind the day lease ------------------------------------------------------

export interface LeasedBriefDeps {
  advance: AdvanceDeps;
  lease: BriefDayLeasePort;
  /** Lease owner id; a fresh UUID per run by default. */
  newOwner?: () => string;
  subrequestBudget?: number;
}

export type LeasedBriefResult =
  | { claimed: false; date: string }
  | ({ claimed: true; date: string } & BriefStagesResult);

export async function runLeasedBriefStages(deps: LeasedBriefDeps, now: Date = new Date()): Promise<LeasedBriefResult> {
  const date = briefDateOf(now);
  const owner = (deps.newOwner ?? (() => crypto.randomUUID()))();
  if (!(await deps.lease.claim(date, owner))) return { claimed: false, date };

  // Until the loop returns, the outcome is "failed": a throw leaves it so, and the release below records the backoff.
  let outcome: BriefLeaseRelease = { failed: true, done: false };
  try {
    const run = await runBriefStages(deps.advance, { subrequestBudget: deps.subrequestBudget ?? BRIEF_SUBREQUEST_BUDGET, now });
    outcome = { failed: false, done: run.done, retryAt: run.retryAt };
    return { claimed: true, date, ...run };
  } finally {
    try {
      await deps.lease.release(date, owner, outcome);
    } catch (error) {
      // The lease simply expires (60 s); the work's own result or failure is what the caller must see.
      reportCaughtError(error, { source: SOURCE, operation: 'releaseLease', level: 'warning', context: { date } });
    }
  }
}
