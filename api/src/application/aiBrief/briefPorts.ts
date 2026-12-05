/**
 * The Daily AI Brief seams: what a fetcher returns, what the pipeline carries between steps, and the
 * repository port the use cases depend on (implemented in `infrastructure/aiBrief/aiBriefRepository.ts`).
 * Types only - no behaviour lives here.
 */
import type { EvidenceLevel, MaturityLevel, RadarCategory } from '@builderforce/ai-brief-contract';
import type { BriefSource, BriefSourceKind } from './briefSources';

// -- fetching ---------------------------------------------------------------

/** One discovery as a source reports it, before dedupe and assessment. */
export interface RawCandidate {
  url: string;
  title: string;
  /** ISO timestamp, or null when the source does not say. */
  publishedAt: string | null;
  /** Plain-text description from the source (<= 600 chars) - the assessor's only evidence. */
  summary: string;
}

export interface FetchContext {
  fetchFn: typeof fetch;
  /** Aborts the request at the per-source timeout. */
  signal: AbortSignal;
  now: Date;
}

/** One fetcher per source KIND. Throws on a failed read; the collector reports it per source. */
export type SourceFetcher = (source: BriefSource, ctx: FetchContext) => Promise<RawCandidate[]>;
export type FetchersByKind = Readonly<Record<BriefSourceKind, SourceFetcher>>;

// -- pipeline ---------------------------------------------------------------

export interface Candidate extends RawCandidate {
  sourceKey: string;
  /** sha256(canonicalUrl). */
  fingerprint: string;
  /** OTHER sources that reported this same URL (set only when there are some); they become corroboration pairs. */
  alsoFrom?: string[];
}

/** A candidate after the LLM assessment: validated, ready to store. */
export interface AssessedItem {
  sourceKey: string;
  fingerprint: string;
  url: string;
  title: string;
  publishedAt: string | null;
  category: RadarCategory;
  summary: string;
  whyItMatters: string;
  evidence: EvidenceLevel;
  maturity: MaturityLevel;
  novelty: number;
  relevance: number;
  repoUrl: string | null;
  license: string | null;
  benchmark: string | null;
  score: number;
  /**
   * Other sources that reported the same story (same URL or a near-duplicate title): what `novelty` was scored
   * with. NOT a stored column - storage keeps one `ai_brief_item_sources` pair per source (`corroboratedBy` below
   * for a new item) and a read derives the count as pairs - 1.
   */
  corroborations: number;
  /** The OTHER source keys behind `corroborations`, so `insertItems` can write their pairs. */
  corroboratedBy?: string[];
}

export interface StoredItem extends AssessedItem {
  id: string;
  /** ISO timestamp. */
  discoveredAt: string;
}

// -- repository -------------------------------------------------------------

export interface IssueRecommendationRecord {
  rank: number;
  title: string;
  rationale: string;
  itemIds: string[];
}

export interface IssueRecord {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  headline: string;
  summary: string;
  publishedAt: string | null;
  emailedAt: string | null;
  /** In rank order. */
  items: StoredItem[];
  recommendations: IssueRecommendationRecord[];
}

export interface IssueSummaryRecord {
  date: string;
  headline: string;
  summary: string;
  itemCount: number;
  topCategories: RadarCategory[];
}

export interface NewIssue {
  date: string;
  headline: string;
  summary: string;
  items: Array<{ itemId: string; rank: number }>;
  recommendations: IssueRecommendationRecord[];
}

export interface LibrarySearch {
  /** Free text, searched with websearch_to_tsquery over title + summary. */
  q?: string;
  category?: RadarCategory;
  /** Keyset position: rows strictly older than (discoveredAt, id). */
  after: { discoveredAt: string; id: string } | null;
  limit: number;
}

export interface AiBriefRepository {
  /** Which of these fingerprints are already stored. */
  existingFingerprints(fingerprints: string[]): Promise<Set<string>>;
  /** Insert, skipping fingerprints that already exist; returns the rows actually written. */
  insertItems(items: AssessedItem[]): Promise<StoredItem[]>;
  /** Items discovered at or after `since`, newest first. */
  itemsDiscoveredSince(since: Date, limit: number): Promise<StoredItem[]>;
  /** Whether the date's issue is live and whether its email run finished (one cheap read). */
  issueState(date: string): Promise<{ published: boolean; emailed: boolean }>;
  /** Write the issue, its item links and its recommendations in ONE transaction, published at `publishedAt`. */
  publishIssue(issue: NewIssue, publishedAt: Date): Promise<void>;
  publishedIssueByDate(date: string): Promise<IssueRecord | null>;
  latestPublishedIssue(): Promise<IssueRecord | null>;
  /** Published issues newest first, strictly before `beforeDate` when given. */
  listPublishedIssues(beforeDate: string | null, limit: number): Promise<IssueSummaryRecord[]>;
  /** Library rows newest first (discovered_at desc, id desc). */
  searchLibrary(search: LibrarySearch): Promise<StoredItem[]>;
  markIssueEmailed(issueId: string, at: Date): Promise<void>;
}

// -- staging (migration 1379) -----------------------------------------------

export interface SourceRunRecord {
  sourceKey: string;
  /** YYYY-MM-DD (UTC). */
  runDate: string;
  status: 'ok' | 'failed';
  /** New candidates this read produced. */
  items: number;
  /** Reads of this source today (1 for the first); a failed read is retried while this is below the limit. */
  attempts: number;
  error: string | null;
  /** ISO instant of the last read. */
  fetchedAt: string;
}

/** A stored item as the near-duplicate and novelty steps see it (its title is all they need). */
export interface RecentItemRef {
  id: string;
  sourceKey: string;
  title: string;
}

/** The pipeline's working state between stages: pending candidates and the per-source read log. */
export interface BriefStagingRepository {
  sourceRunsForDate(date: string): Promise<SourceRunRecord[]>;
  /** Upsert on (date, source). */
  recordSourceRuns(runs: SourceRunRecord[], at: Date): Promise<void>;
  /**
   * Insert pending candidates in ONE multi-row statement. A fingerprint that is already pending is not written
   * twice: the new sighting's source is merged into the stored row's `alsoFrom`. Returns the rows newly inserted.
   */
  upsertCandidates(candidates: Candidate[], at: Date): Promise<number>;
  /** Oldest collected first. */
  pendingCandidates(limit: number): Promise<Candidate[]>;
  deleteCandidates(fingerprints: string[]): Promise<void>;
  /** Items discovered at or after `since`, newest first, for dedupe and TF-IDF. */
  recentItems(since: Date, limit: number): Promise<RecentItemRef[]>;
  itemsByFingerprint(fingerprints: string[]): Promise<Array<{ id: string; fingerprint: string; sourceKey: string }>>;
  /**
   * Record that these sources reported these items. A pair that already exists changes nothing (re-fetching a
   * URL every day never inflates a count). Only a NEW pair on an item discovered at or after `since` (the issue
   * window) lifts that item's novelty by one (capped at 5) and its score by the same amount; the score is
   * `relevance*2 + novelty + maturity + evidence`, so +1 novelty is exactly +1 score (`scoreItem` semantics).
   */
  corroborate(
    pairs: ReadonlyArray<{ itemId: string; sourceKey: string }>,
    since: Date,
  ): Promise<{ added: number; rescored: number }>;
}

// -- the day lease ------------------------------------------------------------

/** What a run reports when it gives the day back. */
export interface BriefLeaseRelease {
  /** The run threw: the failure counter and the exponential backoff advance. */
  failed: boolean;
  /** The day needs no further call: stamp it done so it can never be claimed again. */
  done: boolean;
  /** Not claimable again before this instant (a same-day source retry that is not due yet). */
  retryAt?: Date | null;
}

/**
 * The ONE atomic lease per brief day (`ai_brief_days`). `claim` is a single conditional upsert, so of any number of
 * concurrent callers (lazy reads in several isolates, the operator's "Run now") exactly one wins; the rest get
 * `false` and skip. A claim is also refused for a done day and while a failure's backoff has not elapsed.
 */
export interface BriefDayLeasePort {
  claim(date: string, owner: string): Promise<boolean>;
  /** Give the day back (only if `owner` still holds it): clears the lease and records the outcome. */
  release(date: string, owner: string, outcome: BriefLeaseRelease): Promise<void>;
}
