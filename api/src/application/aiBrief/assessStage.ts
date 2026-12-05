/**
 * Stage 2 of the staged Daily AI Brief: assess up to `ASSESS_PER_STAGE` pending candidates with the pure
 * `assessByRules` and store them as library items. No model, no network: the pending read is the decision's, then
 * six statements (recent titles, item insert, pair insert, pair insert + re-score, delete) - see `briefStageCosts.ts`.
 *
 * Near-duplicates: a candidate whose title is >= `NEAR_DUPLICATE_THRESHOLD` Jaccard-similar to a recent item
 * (or to an earlier candidate of this stage) from ANOTHER source is NOT stored; its source becomes a corroboration
 * PAIR of that item instead. One from the SAME source is simply dropped as a repeat. Every taken candidate is
 * deleted from staging, so a candidate is never assessed twice.
 *
 * CPU (Free: 10 ms). The reference pool is the last `ASSESS_REFERENCE_DAYS` days, at most `RECENT_ITEM_LIMIT` titles,
 * and each reference title is TOKENIZED ONCE (`tokenizeRefs`): the same token sets feed the document frequencies
 * (`bm25Idf`) and the Jaccard comparison. Ten candidates per stage; the keyword regexes are precompiled.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { AiBriefRepository, AssessedItem, BriefStagingRepository, Candidate } from './briefPorts';
import { assessByRules } from './assessByRules';
import { findNearDuplicateIn, tokenizeRefs, tokenizeTitle, type TitleRef, type TokenizedTitle } from './nearDuplicate';
import { buildDocumentFrequenciesFromTokens } from './noveltyScore';
import { ISSUE_WINDOW_HOURS } from './rankItems';

const SOURCE = 'application/aiBrief/assessStage.ts';

export const ASSESS_PER_STAGE = 10;
/** Reference titles come from this many days of the library ... */
export const ASSESS_REFERENCE_DAYS = 7;
/** ... and at most this many of them. */
export const RECENT_ITEM_LIMIT = 300;

export interface AssessStageDeps {
  repo: AiBriefRepository;
  staging: BriefStagingRepository;
}

export interface AssessStageResult {
  assessed: number;
  /** New corroboration pairs recorded on library items. */
  corroborated: number;
  repeats: number;
}

/** A candidate of this stage that became (so far) a new item, with the OTHER sources that reported it. */
interface Pending extends TitleRef {
  candidate: Candidate;
  others: Set<string>;
}

/** One bounded assess step over the pending candidates the decision already read (at least one). */
export async function assessStage(deps: AssessStageDeps, pending: readonly Candidate[], now: Date): Promise<AssessStageResult> {
  const since = new Date(now.getTime() - ASSESS_REFERENCE_DAYS * 86_400_000);
  const recent = await deps.staging.recentItems(since, RECENT_ITEM_LIMIT);
  const references = tokenizeRefs(recent);
  const freqs = buildDocumentFrequenciesFromTokens(references.map((entry) => entry.tokens));

  const existingIds = new Set(recent.map((item) => item.id));
  const fresh: Pending[] = [];
  const freshTokens: Array<TokenizedTitle<Pending>> = [];
  const pairs: Array<{ itemId: string; sourceKey: string }> = [];
  let repeats = 0;
  for (const candidate of pending) {
    const tokens = tokenizeTitle(candidate.title);
    const twin = findNearDuplicateIn<TitleRef>(tokens, [...references, ...freshTokens]);
    if (twin) {
      if (twin.sourceKey === candidate.sourceKey) repeats += 1;
      else if (existingIds.has(twin.id)) {
        // Never the twin's OWN source (a pre-1379 item has no pair for it yet, so it would read as a new sighting).
        for (const sourceKey of new Set([candidate.sourceKey, ...(candidate.alsoFrom ?? [])])) {
          if (sourceKey !== twin.sourceKey) pairs.push({ itemId: twin.id, sourceKey });
        }
      } else {
        const entry = twin as Pending;
        for (const sourceKey of [candidate.sourceKey, ...(candidate.alsoFrom ?? [])]) entry.others.add(sourceKey);
      }
      continue;
    }
    const entry: Pending = {
      id: candidate.fingerprint,
      sourceKey: candidate.sourceKey,
      title: candidate.title,
      candidate,
      others: new Set(candidate.alsoFrom ?? []),
    };
    fresh.push(entry);
    freshTokens.push({ ref: entry, tokens });
  }

  const items: AssessedItem[] = fresh.map((entry) => {
    const others = [...entry.others].filter((sourceKey) => sourceKey !== entry.sourceKey);
    return { ...assessByRules(entry.candidate, { now, freqs, corroborations: others.length }), corroboratedBy: others };
  });
  const stored = await insertIsolating(deps.repo, items);
  const issueWindowStart = new Date(now.getTime() - ISSUE_WINDOW_HOURS * 3_600_000);
  let corroborated = 0;
  if (pairs.length > 0) {
    try {
      corroborated = (await deps.staging.corroborate(pairs, issueWindowStart)).added;
    } catch (error) {
      // A corroboration is a bonus; it must not keep the batch (and so the day) from moving on.
      reportCaughtError(error, { source: SOURCE, operation: 'corroborate', level: 'warning' });
    }
  }
  await deps.staging.deleteCandidates(pending.map((candidate) => candidate.fingerprint));

  return { assessed: stored, corroborated, repeats };
}

/**
 * ONE multi-row insert normally. If it throws (a poison row), insert the items one by one: the bad one is reported
 * and skipped (its candidate is still deleted by the caller), so one malformed candidate can never stall the batch,
 * and with it the day, forever.
 */
async function insertIsolating(repo: AiBriefRepository, items: AssessedItem[]): Promise<number> {
  try {
    return (await repo.insertItems(items)).length;
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'insertItems', context: { items: items.length } });
  }
  let stored = 0;
  for (const item of items) {
    try {
      stored += (await repo.insertItems([item])).length;
    } catch (error) {
      reportCaughtError(error, { source: SOURCE, operation: 'insertItems.skipPoison', context: { sourceKey: item.sourceKey, fingerprint: item.fingerprint } });
    }
  }
  return stored;
}
