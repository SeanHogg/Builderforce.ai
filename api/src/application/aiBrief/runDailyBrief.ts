/**
 * The Daily AI Brief use case - one run per UTC date.
 *
 *   sources -> fetch -> dedupe -> assess (LLM) -> store (library) -> select -> compose (LLM) -> publish
 *
 * IDEMPOTENT per date: when today's issue already exists and is published the run does NOTHING (no
 * fetching, no model calls), so a forced re-run or a retried cron tick costs nothing. The issue, its item
 * links and its recommendations are written in ONE transaction (`repo.publishIssue`), and only then does
 * `onPublished` run (the cache-version bump), so a reader never sees a half-written issue and never a
 * stale cached one.
 *
 * Every failure mode that leaves the day without an issue is COUNTED in the result, not thrown: failed
 * sources, failed assessment batches, dropped items, too few items, a failed composition. The sweep
 * summary prints them all. Only a failed database write throws.
 */
import type { JsonDispatch } from '../llm/completeJson';
import type { AiBriefRepository, FetchersByKind } from './briefPorts';
import { BRIEF_SOURCES, type BriefSource } from './briefSources';
import { assessCandidates } from './assessCandidates';
import { collectCandidates } from './collectCandidates';
import { composeIssue } from './composeIssue';
import { ISSUE_WINDOW_HOURS, selectIssueItems } from './rankItems';

/** The library read for composition; far above `ISSUE_ITEM_LIMIT`, so ranking has real choice. */
const COMPOSE_POOL_LIMIT = 300;

export interface RunDailyBriefDeps {
  repo: AiBriefRepository;
  fetchers: FetchersByKind;
  dispatch: JsonDispatch;
  /** The cache-version bump (or any "an issue is now live" side effect). */
  onPublished: () => Promise<void>;
  sources?: readonly BriefSource[];
  fetchFn?: typeof fetch;
  now?: Date;
}

export type DailyBriefStatus = 'already-published' | 'published' | 'no-issue';

export interface DailyBriefResult {
  /** YYYY-MM-DD (UTC). */
  date: string;
  status: DailyBriefStatus;
  fetched: number;
  /** New candidates that went to the assessor. */
  newCandidates: number;
  assessed: number;
  failedBatches: number;
  droppedItems: number;
  failedSources: number;
  /** Items in the published issue. */
  issueItems: number;
  /** Set when status is `no-issue`. */
  noIssueReason?: 'too-few-items' | 'llm-failed';
}

export const briefDateOf = (now: Date): string => now.toISOString().slice(0, 10);

export async function runDailyBrief(deps: RunDailyBriefDeps): Promise<DailyBriefResult> {
  const now = deps.now ?? new Date();
  const date = briefDateOf(now);
  const result: DailyBriefResult = {
    date, status: 'no-issue', fetched: 0, newCandidates: 0, assessed: 0,
    failedBatches: 0, droppedItems: 0, failedSources: 0, issueItems: 0,
  };

  if (await deps.repo.isIssuePublished(date)) return { ...result, status: 'already-published' };

  const collected = await collectCandidates({
    repo: deps.repo,
    fetchers: deps.fetchers,
    sources: deps.sources ?? BRIEF_SOURCES,
    fetchFn: deps.fetchFn,
    now,
  });
  result.fetched = collected.fetched;
  result.newCandidates = collected.candidates.length;
  result.failedSources = collected.failures.length;

  if (collected.candidates.length > 0) {
    const assessment = await assessCandidates(deps.dispatch, collected.candidates);
    result.failedBatches = assessment.failedBatches;
    result.droppedItems = assessment.droppedItems;
    if (assessment.assessed.length > 0) {
      const stored = await deps.repo.insertItems(assessment.assessed);
      result.assessed = stored.length;
    }
  }

  const pool = await deps.repo.itemsDiscoveredSince(new Date(now.getTime() - ISSUE_WINDOW_HOURS * 3_600_000), COMPOSE_POOL_LIMIT);
  const selected = selectIssueItems(pool, now);
  const composed = await composeIssue(deps.dispatch, selected);
  if (!composed.ok) return { ...result, noIssueReason: composed.reason };

  await deps.repo.publishIssue(
    {
      date,
      headline: composed.issue.headline,
      summary: composed.issue.summary,
      items: selected.map((item, index) => ({ itemId: item.id, rank: index + 1 })),
      recommendations: composed.issue.recommendations,
    },
    now,
  );
  await deps.onPublished();
  return { ...result, status: 'published', issueItems: selected.length };
}

/** The one-line sweep summary: `fetched 142, new 48, assessed 46, failed-batches 0, issue 2026-12-04 (12 items)`. */
export function describeDailyBrief(result: DailyBriefResult): string {
  if (result.status === 'already-published') return `issue ${result.date} already published`;
  const head = `fetched ${result.fetched}, new ${result.newCandidates}, assessed ${result.assessed}, dropped ${result.droppedItems}, failed-batches ${result.failedBatches}, failed-sources ${result.failedSources}`;
  return result.status === 'published'
    ? `${head}, issue ${result.date} (${result.issueItems} items)`
    : `${head}, no issue (${result.noIssueReason === 'llm-failed' ? 'composition failed' : 'fewer than 3 qualifying items'})`;
}
