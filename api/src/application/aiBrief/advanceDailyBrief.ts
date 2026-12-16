/**
 * The Daily AI Brief stage machine (docs/specs/daily-ai-brief.md): ONE bounded stage per step, idempotent, no model,
 * no cron. It is two functions so the budgeted runner (`runBriefStages.ts`, the ONLY driver) can look BEFORE it
 * leaps:
 *
 *   decideBriefStage  reads the day's state (a handful of cheap reads, counted in `reads`) and says which stage is next
 *   runBriefStage     runs that stage and reports its summary, whether the day is done, and its subrequest `cost`
 *
 *   issue published, email unfinished -> email: one batch (<= 8 sends, under the daily cap, rotating audience)
 *   a source is due (never read today, or failed >= 30 min ago with attempts left) -> collect: <= 4 sources
 *   candidates pending                -> assess: <= 10 candidates with `assessByRules`, stored as library items
 *   issue not published               -> publish: rank + compose + one transaction (or "no issue", < 3 topical items); idle
 *                                        instead while a failed source's retry is still owed, so the retry runs first
 *   issue published and emailed       -> complete (or idle until a failed source's retry falls due)
 *
 * Every call reports `done` (the day needs no more calls) and a one-line `summary` with counts and per-source
 * failures, and never throws on a source failure (it is recorded). Only a failed database write throws.
 */
import type { AiBriefRepository, BriefStagingRepository, Candidate, FetchersByKind, SourceRunRecord } from './briefPorts';
import { BRIEF_SOURCES, type BriefSource } from './briefSources';
import { stageCost, BRIEF_EMAIL_SENDS_PER_BATCH } from './briefStageCosts';
import { assessStage, ASSESS_PER_STAGE } from './assessStage';
import { collectStage, planSourceReads } from './collectStage';
import { publishStage } from './publishStage';
import { MIN_ISSUE_ITEMS } from './rankItems';

/** What the email stage reports (a subset of `BriefEmailResult`). */
export interface BriefEmailProgress {
  status: 'no-issue' | 'already-emailed' | 'sent';
  complete: boolean;
  capReached: boolean;
  summary: string;
  /** Sends THIS call attempted (never the run's cumulative total); defaults to the batch size when not reported. */
  recipients?: number;
}

export interface AdvanceDeps {
  repo: AiBriefRepository;
  staging: BriefStagingRepository;
  fetchers: FetchersByKind;
  /** The cache-version bump (or any "an issue is now live" side effect). */
  onPublished: () => Promise<void>;
  /** One bounded email batch for today's published issue. */
  emailBatch: (now: Date) => Promise<BriefEmailProgress>;
  sources?: readonly BriefSource[];
  fetchFn?: typeof fetch;
}

export type AdvanceStage = 'complete' | 'idle' | 'email' | 'collect' | 'assess' | 'publish' | 'no-issue';

export interface AdvanceResult {
  /** YYYY-MM-DD (UTC). */
  date: string;
  stage: AdvanceStage;
  /** True when the day needs no further call (emailed or capped with no retry owed, or no issue possible). */
  done: boolean;
  summary: string;
  /** Estimated subrequests the stage spent (decision reads excluded; see `briefStageCosts.ts`). */
  cost: number;
  /** Set when the day is waiting for a failed source's retry: nothing to do before this instant. */
  retryAt?: Date;
}

export const briefDateOf = (now: Date): string => now.toISOString().slice(0, 10);

/** The next step of the day, with the reads that decided it (so the stage does not repeat them). */
export type BriefStageDecision =
  | { kind: 'complete'; reads: number }
  | { kind: 'idle'; reads: number; retryAt: Date }
  | { kind: 'email'; reads: number; retryAt: Date | null; retryDue: boolean }
  | { kind: 'collect'; reads: number; due: BriefSource[]; runs: SourceRunRecord[] }
  | { kind: 'assess'; reads: number; pending: Candidate[] }
  | { kind: 'publish'; reads: number };

/** A decision that runs a stage (`complete` and `idle` run nothing and cost no budget). */
export type RunnableDecision = Exclude<BriefStageDecision, { kind: 'complete' } | { kind: 'idle' }>;

export const isRunnable = (decision: BriefStageDecision): decision is RunnableDecision =>
  decision.kind !== 'complete' && decision.kind !== 'idle';

export async function decideBriefStage(deps: AdvanceDeps, now: Date): Promise<BriefStageDecision> {
  const date = briefDateOf(now);
  const state = await deps.repo.issueState(date);
  const runs = await deps.staging.sourceRunsForDate(date);
  const plan = planSourceReads(deps.sources ?? BRIEF_SOURCES, runs, now);
  let reads = 2;

  if (state.published && !state.emailed) {
    return { kind: 'email', reads, retryAt: plan.retryAt, retryDue: plan.due.length > 0 };
  }
  if (plan.due.length > 0) return { kind: 'collect', reads, due: plan.due, runs };

  const pending = await deps.staging.pendingCandidates(ASSESS_PER_STAGE);
  reads += 1;
  if (pending.length > 0) return { kind: 'assess', reads, pending };

  if (!state.published) {
    // A failed source's retry is still owed: wait for it (idle) rather than publishing without it. Once it has run
    // (or used its attempts) the day publishes, and a day with no source left to retry never waits.
    if (plan.retryAt) return { kind: 'idle', reads, retryAt: plan.retryAt };
    return { kind: 'publish', reads };
  }
  return plan.retryAt ? { kind: 'idle', reads, retryAt: plan.retryAt } : { kind: 'complete', reads };
}

export async function runBriefStage(deps: AdvanceDeps, decision: RunnableDecision, now: Date): Promise<AdvanceResult> {
  const date = briefDateOf(now);
  const result = (stage: AdvanceStage, done: boolean, summary: string, cost: number, retryAt?: Date): AdvanceResult => ({
    date,
    stage,
    done,
    summary,
    cost,
    ...(retryAt ? { retryAt } : {}),
  });

  switch (decision.kind) {
    case 'email': {
      const email = await deps.emailBatch(now);
      const finished = email.status !== 'sent' || email.complete || email.capReached;
      // A failed source that still owes a retry keeps the day open (the library keeps filling after the email).
      const owed = decision.retryDue || decision.retryAt !== null;
      const cost = stageCost('email', email.recipients ?? BRIEF_EMAIL_SENDS_PER_BATCH);
      return result('email', finished && !owed, `email: ${email.summary}`, cost, finished && !decision.retryDue ? decision.retryAt ?? undefined : undefined);
    }
    case 'collect': {
      const sources = deps.sources ?? BRIEF_SOURCES;
      const collected = await collectStage(
        { repo: deps.repo, staging: deps.staging, fetchers: deps.fetchers, sources, fetchFn: deps.fetchFn },
        date,
        now,
        { due: decision.due, runs: decision.runs },
      );
      const failed = collected.failures.length > 0 ? `, failed ${collected.failures.map((f) => `${f.sourceKey} (${f.message})`).join('; ')}` : '';
      return result(
        'collect',
        false,
        `collect: ${collected.sources} sources, fetched ${collected.fetched}, stored ${collected.stored}, corroborated ${collected.corroborated}, ${collected.remainingSources} sources left${failed}`,
        stageCost('collect', collected.sources),
      );
    }
    case 'assess': {
      const assessed = await assessStage({ repo: deps.repo, staging: deps.staging }, decision.pending, now);
      return result(
        'assess',
        false,
        `assess: stored ${assessed.assessed}, corroborated ${assessed.corroborated}, repeats ${assessed.repeats}`,
        stageCost('assess', 0),
      );
    }
    case 'publish': {
      const published = await publishStage({ repo: deps.repo, onPublished: deps.onPublished }, date, now);
      return published.published
        ? result('publish', false, `publish: issue ${date} (${published.items} items, ${published.recommendations} recommendations)`, stageCost('publish', 0))
        : result('no-issue', true, `no issue ${date}: only ${published.qualifying} qualifying items (need ${MIN_ISSUE_ITEMS})`, stageCost('publish', 0));
    }
  }
}

/** The result of a decision that runs nothing (`complete` or `idle`). */
export function settledResult(decision: Exclude<BriefStageDecision, RunnableDecision>, date: string): AdvanceResult {
  if (decision.kind === 'complete') return { date, stage: 'complete', done: true, summary: `issue ${date} published and emailed`, cost: 0 };
  return { date, stage: 'idle', done: false, summary: `waiting to retry a failed source at ${decision.retryAt.toISOString()}`, cost: 0, retryAt: decision.retryAt };
}
