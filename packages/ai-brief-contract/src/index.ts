/**
 * Daily AI Brief wire contract (docs/specs/daily-ai-brief.md). Brief CONTENT is English (LLM output);
 * everything here is the shape the api serves and the frontend reads.
 */

/**
 * The neutral category for an item no radar area claims (labelled "Other"). It is a member of
 * `RADAR_CATEGORIES` by construction (the array below lists this constant), but it is NOT a topical area:
 * it never carries a recommendation, never leads an issue and never shows as a topic badge or top category.
 */
export const GENERAL_CATEGORY = 'general' as const;

export const RADAR_CATEGORIES = [
  'llm-innovation',
  'local-inference',
  'agentic-ai',
  'ai-memory',
  'ai-training',
  'runtime-innovation',
  'agi-si',
  'cost-optimization',
  'ai-security',
  'benchmarks',
  // LAST on purpose: it has no keywords and loses every tie. An item no radar area claims strongly enough
  // lands here instead of being forced into a real category with that category's claims.
  GENERAL_CATEGORY,
] as const;
export type RadarCategory = (typeof RADAR_CATEGORIES)[number];

/** Every radar category that is a real topical area: all but `GENERAL_CATEGORY`. */
export type TopicalCategory = Exclude<RadarCategory, typeof GENERAL_CATEGORY>;

export function isTopicalCategory(category: RadarCategory): category is TopicalCategory {
  return category !== GENERAL_CATEGORY;
}

export const EVIDENCE_LEVELS = ['verified', 'claim', 'unknown'] as const;
export type EvidenceLevel = (typeof EVIDENCE_LEVELS)[number];

export const MATURITY_LEVELS = ['research', 'prototype', 'beta', 'production'] as const;
export type MaturityLevel = (typeof MATURITY_LEVELS)[number];

export const SOURCE_GROUPS = ['research', 'models-benchmarks', 'agentic', 'frontier'] as const;
export type SourceGroup = (typeof SOURCE_GROUPS)[number];

export interface BriefItemDto {
  id: string;
  url: string;
  title: string;
  sourceKey: string;
  sourceLabel: string;
  sourceGroup: SourceGroup;
  publishedAt: string | null;
  discoveredAt: string;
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
}

export interface BriefRecommendationDto {
  rank: number;
  title: string;
  rationale: string;
  itemIds: string[];
}

export interface BriefIssueDto {
  /** YYYY-MM-DD (UTC). */
  date: string;
  headline: string;
  summary: string;
  publishedAt: string;
  items: BriefItemDto[];
  recommendations: BriefRecommendationDto[];
}

export interface BriefIssueSummaryDto {
  date: string;
  headline: string;
  summary: string;
  itemCount: number;
  topCategories: RadarCategory[];
}

export interface BriefIssueListDto {
  issues: BriefIssueSummaryDto[];
  nextCursor: string | null;
}

export interface BriefLibraryQuery {
  q?: string;
  category?: RadarCategory;
  cursor?: string;
  limit?: number;
}

export interface BriefLibraryDto {
  items: BriefItemDto[];
  nextCursor: string | null;
}

export const AI_BRIEF_ROUTES = {
  /** 200 BriefIssueDto | 404 { error: 'no_issue' } */
  latest: '/api/ai-brief/latest',
  /** ?cursor=&limit= (<= 30) -> BriefIssueListDto */
  issues: '/api/ai-brief/issues',
  /** 200 BriefIssueDto | 404 */
  issue: (date: string) => `/api/ai-brief/issues/${date}`,
  /** ?q=&category=&cursor=&limit= (<= 50) -> BriefLibraryDto */
  library: '/api/ai-brief/library',
} as const;

/** The email_preferences column that is the Daily AI Brief opt-out. */
export const BRIEF_EMAIL_CATEGORY = 'digests' as const;

export const BRIEF_PATHS = {
  latest: '/blog/brief',
  issue: (date: string) => `/blog/brief/${date}`,
  library: '/blog/brief/library',
} as const;

const DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Strict YYYY-MM-DD that is also a real calendar date (no 2026-02-30). */
export function isBriefDate(value: string): boolean {
  const match = DATE_SHAPE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

export function isRadarCategory(value: string): value is RadarCategory {
  return (RADAR_CATEGORIES as readonly string[]).includes(value);
}
