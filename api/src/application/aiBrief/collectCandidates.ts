/**
 * Step 1+2 of the Daily AI Brief: fetch every source in parallel, then dedupe.
 *
 *   - each source has its own 10 s timeout (`AbortSignal.timeout`), so one slow feed cannot stall the run;
 *   - a failing source is REPORTED (logged with its key, counted in `errors`) and the rest carry on;
 *   - a candidate with no canonical URL, no title, or older than `MAX_CANDIDATE_AGE_DAYS` is dropped;
 *   - candidates whose fingerprint is already stored are skipped (and returned as `known`); a URL repeated in this
 *     run by ANOTHER source is kept once, with that source on `alsoFrom` (a corroboration, not a silent drop);
 *   - at most `MAX_NEW_CANDIDATES` survive: the newest of each source, taken round-robin across sources
 *     so one prolific feed (arXiv) cannot crowd out the rest.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { fingerprintUrl } from './canonicalUrl';
import { stripControlChars } from './controlChars';
import type { AiBriefRepository, Candidate, FetchersByKind, RawCandidate } from './briefPorts';
import type { BriefSource } from './briefSources';

export const SOURCE_TIMEOUT_MS = 10_000;
export const MAX_NEW_CANDIDATES = 60;
/** Blog feeds return their whole archive; an item older than this is not "today's" discovery. */
export const MAX_CANDIDATE_AGE_DAYS = 14;

const SOURCE = 'application/aiBrief/collectCandidates.ts';

export interface CollectDeps {
  repo: Pick<AiBriefRepository, 'existingFingerprints'>;
  fetchers: FetchersByKind;
  sources: readonly BriefSource[];
  fetchFn?: typeof fetch;
  now: Date;
  /** Cap on survivors; default `MAX_NEW_CANDIDATES`. The staged pipeline passes its per-stage cap. */
  maxCandidates?: number;
}

export interface SourceFailure {
  sourceKey: string;
  message: string;
}

export interface CollectResult {
  /** Candidates read across every source, before any filtering. */
  fetched: number;
  /** Survivors, capped and balanced, newest first within each source. */
  candidates: Candidate[];
  /** Candidates dropped because their fingerprint was already stored. */
  alreadyKnown: number;
  /** Those already-known candidates themselves: a known URL reported by another source is a corroboration. */
  known: Candidate[];
  failures: SourceFailure[];
}

interface SourceBatch {
  sourceKey: string;
  raw: RawCandidate[];
}

/** Newest first; an undated item sorts after every dated one. */
function byNewest(a: RawCandidate, b: RawCandidate): number {
  const at = a.publishedAt ? Date.parse(a.publishedAt) : Number.NEGATIVE_INFINITY;
  const bt = b.publishedAt ? Date.parse(b.publishedAt) : Number.NEGATIVE_INFINITY;
  return bt - at;
}

async function fetchSource(source: BriefSource, deps: CollectDeps): Promise<SourceBatch> {
  const fetcher = deps.fetchers[source.kind];
  const raw = await fetcher(source, {
    // Bound, as `createBoardProvider` does: stored on this object and called as `ctx.fetchFn(...)`, the global fetch
    // runs with `this` set to the object and Workers throws "Illegal invocation" — which failed every source in production.
    fetchFn: (deps.fetchFn ?? fetch).bind(globalThis),
    signal: AbortSignal.timeout(SOURCE_TIMEOUT_MS),
    now: deps.now,
  });
  return { sourceKey: source.key, raw };
}

/** Round-robin: one item from each source in turn until the cap is reached. */
function balance(perSource: Candidate[][], cap: number): Candidate[] {
  const picked: Candidate[] = [];
  for (let round = 0; picked.length < cap; round += 1) {
    let tookAny = false;
    for (const list of perSource) {
      const next = list[round];
      if (!next) continue;
      picked.push(next);
      tookAny = true;
      if (picked.length >= cap) break;
    }
    if (!tookAny) break;
  }
  return picked;
}

export async function collectCandidates(deps: CollectDeps): Promise<CollectResult> {
  const settled = await Promise.allSettled(deps.sources.map((source) => fetchSource(source, deps)));

  const failures: SourceFailure[] = [];
  const batches: SourceBatch[] = [];
  settled.forEach((outcome, index) => {
    const source = deps.sources[index]!;
    if (outcome.status === 'fulfilled') {
      batches.push(outcome.value);
      return;
    }
    const message = outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason);
    failures.push({ sourceKey: source.key, message });
    reportCaughtError(outcome.reason, {
      source: SOURCE,
      operation: 'fetchSource',
      level: 'warning',
      context: { sourceKey: source.key, kind: source.kind },
    });
  });

  const fetched = batches.reduce((total, batch) => total + batch.raw.length, 0);
  const oldest = deps.now.getTime() - MAX_CANDIDATE_AGE_DAYS * 86_400_000;

  // The first sighting of a URL in this batch is the candidate; the same URL from ANOTHER source is not dropped
  // silently - it is recorded on that candidate (`alsoFrom`) and becomes a corroboration pair downstream.
  const firstSeen = new Map<string, Candidate>();
  const perSource: Candidate[][] = [];
  for (const batch of batches) {
    const list: Candidate[] = [];
    for (const raw of [...batch.raw].sort(byNewest)) {
      // Control characters (a NUL fails the whole insert) are stripped here for EVERY source, whatever its fetcher did.
      const title = stripControlChars(raw.title).trim();
      if (!title) continue;
      if (raw.publishedAt && Date.parse(raw.publishedAt) < oldest) continue;
      const url = stripControlChars(raw.url);
      const fingerprint = await fingerprintUrl(url);
      if (!fingerprint) continue;
      const first = firstSeen.get(fingerprint);
      if (first) {
        if (first.sourceKey !== batch.sourceKey && !(first.alsoFrom ?? []).includes(batch.sourceKey)) {
          first.alsoFrom = [...(first.alsoFrom ?? []), batch.sourceKey];
        }
        continue;
      }
      const candidate: Candidate = { ...raw, url, title, summary: stripControlChars(raw.summary), sourceKey: batch.sourceKey, fingerprint };
      firstSeen.set(fingerprint, candidate);
      list.push(candidate);
    }
    perSource.push(list);
  }
  const seen = new Set(firstSeen.keys());

  const known = await deps.repo.existingFingerprints([...seen]);
  const fresh = perSource.map((list) => list.filter((candidate) => !known.has(candidate.fingerprint)));
  return {
    fetched,
    candidates: balance(fresh, deps.maxCandidates ?? MAX_NEW_CANDIDATES),
    alreadyKnown: [...seen].filter((fingerprint) => known.has(fingerprint)).length,
    known: perSource.flatMap((list) => list.filter((candidate) => known.has(candidate.fingerprint))),
    failures,
  };
}
