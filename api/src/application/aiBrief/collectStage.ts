/**
 * Stage 1 of the staged Daily AI Brief: read the next few sources that are due and park their new items as pending
 * candidates (`ai_brief_candidates`). Bounded for the Free per-invocation budget (see `briefStageCosts.ts`):
 * at most `COLLECT_SOURCES_PER_STAGE` fetches, then 5 statements (known-item lookup, item lookup, pair insert,
 * ONE multi-row candidate upsert, ONE run upsert) - the decision's read of today's runs is counted by the loop.
 *
 * EVERY new candidate is stored: the pending table is the buffer and the assess stage drains it ten at a time, so
 * a prolific feed is paced by assessing, never by dropping. `MAX_COLLECTED_PER_STAGE` is only a guard far above any
 * realistic volume (four feeds), so one runaway feed cannot make a single statement unbounded.
 *
 * A source's run is recorded AFTER its candidates are stored, so a failed write retries that source. A failing
 * source is recorded `failed` with its attempt count and retried the same day once `SOURCE_RETRY_AFTER_MS` has
 * passed, up to `SOURCE_MAX_ATTEMPTS` reads (`planSourceReads`). A known library URL (or one already pending, or one
 * repeated by another source in the batch) is a corroboration PAIR, never a second row.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { AiBriefRepository, BriefStagingRepository, Candidate, FetchersByKind, SourceRunRecord } from './briefPorts';
import type { BriefSource } from './briefSources';
import { BRIEF_COLLECT_SOURCES_PER_STAGE } from './briefStageCosts';
import { collectCandidates } from './collectCandidates';
import { ISSUE_WINDOW_HOURS } from './rankItems';
import { errorMessageOf } from '../../domain/shared/errors';

const SOURCE = 'application/aiBrief/collectStage.ts';

export const COLLECT_SOURCES_PER_STAGE = BRIEF_COLLECT_SOURCES_PER_STAGE;
/** A guard far above realistic volumes, NOT a budget: the pending table buffers everything collected. */
export const MAX_COLLECTED_PER_STAGE = 500;
/** A failed source is read again (same day) after this long ... */
export const SOURCE_RETRY_AFTER_MS = 30 * 60_000;
/** ... until it has been read this many times. */
export const SOURCE_MAX_ATTEMPTS = 3;
const ERROR_MAX_CHARS = 300;

export interface CollectStageDeps {
  repo: AiBriefRepository;
  staging: BriefStagingRepository;
  fetchers: FetchersByKind;
  sources: readonly BriefSource[];
  fetchFn?: typeof fetch;
}

export interface CollectStageResult {
  sources: number;
  fetched: number;
  stored: number;
  failures: Array<{ sourceKey: string; message: string }>;
  /** New corroboration pairs recorded (a repeat sighting by a listed source is not counted). */
  corroborated: number;
  remainingSources: number;
}

export interface SourcePlan {
  /** Sources to read now: never read today, or failed with attempts left and the retry wait elapsed. */
  due: BriefSource[];
  /** The earliest instant a failed source with attempts left becomes due, or null when none is waiting. */
  retryAt: Date | null;
}

/** Which sources a collect stage reads now, and when the next retry falls due. Pure. */
export function planSourceReads(sources: readonly BriefSource[], runs: readonly SourceRunRecord[], now: Date): SourcePlan {
  const byKey = new Map(runs.map((run) => [run.sourceKey, run]));
  const due: BriefSource[] = [];
  let retryAt: Date | null = null;
  for (const source of sources) {
    const run = byKey.get(source.key);
    if (!run) {
      due.push(source);
      continue;
    }
    if (run.status !== 'failed' || run.attempts >= SOURCE_MAX_ATTEMPTS) continue;
    const readyAt = new Date(Date.parse(run.fetchedAt) + SOURCE_RETRY_AFTER_MS);
    if (readyAt.getTime() <= now.getTime()) due.push(source);
    else if (!retryAt || readyAt < retryAt) retryAt = readyAt;
  }
  return { due, retryAt };
}

/** One bounded collect step over the sources the decision found due (at least one). */
export async function collectStage(
  deps: CollectStageDeps,
  date: string,
  now: Date,
  plan: { due: readonly BriefSource[]; runs: readonly SourceRunRecord[] },
): Promise<CollectStageResult> {
  const batch = plan.due.slice(0, COLLECT_SOURCES_PER_STAGE);

  const collected = await collectCandidates({
    // Known = already a library item. A URL that is only PENDING is upserted, which merges its new source into
    // the pending row instead of reading the candidate table a second time.
    repo: { existingFingerprints: (fingerprints) => deps.repo.existingFingerprints(fingerprints) },
    fetchers: deps.fetchers,
    sources: batch,
    fetchFn: deps.fetchFn,
    now,
    maxCandidates: MAX_COLLECTED_PER_STAGE,
  });

  // A corroboration is a bonus: a failure here is reported and never takes the stage (and so the day) down.
  let corroborated = 0;
  try {
    corroborated = await corroborateKnown(deps.staging, collected.known, now);
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'corroborateKnown', level: 'warning', context: { date } });
  }

  // ONE multi-row upsert normally. If it throws (a poison row), fall back to one upsert per source so the bad
  // source is recorded `failed` (and retried on the usual schedule) while the others still store their items.
  const { stored, failures: upsertFailures } = await storeCandidates(deps.staging, batch, collected.candidates, now, date);

  const failed = new Map([...collected.failures, ...upsertFailures].map((failure) => [failure.sourceKey, failure.message]));
  const attemptsBefore = new Map(plan.runs.map((run) => [run.sourceKey, run.attempts]));
  const unstored = new Set(upsertFailures.map((failure) => failure.sourceKey));
  const runs: SourceRunRecord[] = batch.map((source) => ({
    sourceKey: source.key,
    runDate: date,
    status: failed.has(source.key) ? 'failed' : 'ok',
    items: unstored.has(source.key) ? 0 : collected.candidates.filter((candidate) => candidate.sourceKey === source.key).length,
    attempts: (attemptsBefore.get(source.key) ?? 0) + 1,
    error: failed.has(source.key) ? failed.get(source.key)!.slice(0, ERROR_MAX_CHARS) : null,
    fetchedAt: now.toISOString(),
  }));
  await deps.staging.recordSourceRuns(runs, now);

  return {
    sources: batch.length,
    fetched: collected.fetched,
    stored,
    failures: [...collected.failures, ...upsertFailures],
    corroborated,
    remainingSources: plan.due.length - batch.length,
  };
}

async function storeCandidates(
  staging: BriefStagingRepository,
  batch: readonly BriefSource[],
  candidates: Candidate[],
  now: Date,
  date: string,
): Promise<{ stored: number; failures: Array<{ sourceKey: string; message: string }> }> {
  try {
    return { stored: await staging.upsertCandidates(candidates, now), failures: [] };
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'upsertCandidates', context: { date } });
  }
  let stored = 0;
  const failures: Array<{ sourceKey: string; message: string }> = [];
  for (const source of batch) {
    const mine = candidates.filter((candidate) => candidate.sourceKey === source.key);
    if (mine.length === 0) continue;
    try {
      stored += await staging.upsertCandidates(mine, now);
    } catch (error) {
      reportCaughtError(error, { source: SOURCE, operation: 'upsertCandidates.source', context: { date, sourceKey: source.key } });
      failures.push({ sourceKey: source.key, message: `could not store candidates: ${errorMessageOf(error)}` });
    }
  }
  return { stored, failures };
}

/**
 * Library items another source reported again: one (item, source) pair per sighting, inserted together with the
 * sources that repeated the URL inside the batch. The pair table's key makes a repeat a no-op (re-fetching the same
 * URL every day never inflates a count) and an item outside the issue window is not re-scored.
 */
async function corroborateKnown(
  staging: BriefStagingRepository,
  known: ReadonlyArray<{ fingerprint: string; sourceKey: string; alsoFrom?: string[] }>,
  now: Date,
): Promise<number> {
  if (known.length === 0) return 0;
  const items = await staging.itemsByFingerprint(known.map((candidate) => candidate.fingerprint));
  const itemOf = new Map(items.map((item) => [item.fingerprint, item]));
  const pairs: Array<{ itemId: string; sourceKey: string }> = [];
  for (const candidate of known) {
    const item = itemOf.get(candidate.fingerprint);
    if (!item) continue;
    // The item's OWN source is never a corroboration. A row stored before the pair table (migration 1379) has no
    // pair for its own source yet, so inserting one would read as a "new" sighting and bump novelty for nothing.
    for (const sourceKey of new Set([candidate.sourceKey, ...(candidate.alsoFrom ?? [])])) {
      if (sourceKey !== item.sourceKey) pairs.push({ itemId: item.id, sourceKey });
    }
  }
  if (pairs.length === 0) return 0;
  const since = new Date(now.getTime() - ISSUE_WINDOW_HOURS * 3_600_000);
  return (await staging.corroborate(pairs, since)).added;
}
