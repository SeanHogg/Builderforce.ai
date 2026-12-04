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
  /** True when an issue for this UTC date exists AND is published. */
  isIssuePublished(date: string): Promise<boolean>;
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
