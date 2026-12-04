/**
 * The Daily AI Brief read use cases - what the public routes serve.
 *
 * EVERY read goes through `getOrSetCached` under the `ai-brief` VERSION TOKEN
 * (`bumpCacheVersion(env, 'ai-brief')` on publish), so a read stays cached until the next issue exists and
 * is then orphaned in one write. The library search keyspace is unbounded (free text), which is exactly why
 * the token is folded into its key: stale entries age out by TTL instead of needing invalidation.
 *
 * Cursors are opaque base64url strings: the `issue_date` for the issue list, `(discovered_at, id)` for the
 * library. A cursor that does not decode is an `InvalidCursorError` (the route answers 400).
 */
import {
  type BriefIssueDto,
  type BriefIssueListDto,
  type BriefItemDto,
  type BriefLibraryDto,
  type BriefLibraryQuery,
  isBriefDate,
} from '@builderforce/ai-brief-contract';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { limitParam } from '../../domain/shared/boundedInt';
import { getCacheVersion, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { AiBriefDbRepository } from '../../infrastructure/aiBrief/aiBriefRepository';
import type { AiBriefRepository, IssueRecord, StoredItem } from './briefPorts';
import { describeBriefSource } from './briefSources';

/** The cache version token key; bumped on publish. */
export const AI_BRIEF_VERSION_KEY = 'ai-brief';

export const ISSUES_DEFAULT_LIMIT = 10;
export const ISSUES_MAX_LIMIT = 30;
export const LIBRARY_DEFAULT_LIMIT = 20;
export const LIBRARY_MAX_LIMIT = 50;
export const MAX_QUERY_CHARS = 200;

const CACHE_TTL = { kvTtlSeconds: 6 * 3_600, l1TtlMs: 60_000 } as const;

export class InvalidCursorError extends Error {
  constructor() {
    super('invalid_cursor');
    this.name = 'InvalidCursorError';
  }
}

// -- cursors ----------------------------------------------------------------

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): string | null {
  try {
    const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
    const binary = atob(padded);
    return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  } catch {
    return null;
  }
}

export const encodeIssueCursor = (issueDate: string): string => toBase64Url(issueDate);

export function decodeIssueCursor(cursor: string): string {
  const date = fromBase64Url(cursor);
  if (date === null || !isBriefDate(date)) throw new InvalidCursorError();
  return date;
}

export const encodeLibraryCursor = (item: { discoveredAt: string; id: string }): string =>
  toBase64Url(`${item.discoveredAt}|${item.id}`);

export function decodeLibraryCursor(cursor: string): { discoveredAt: string; id: string } {
  const decoded = fromBase64Url(cursor);
  const [discoveredAt, id, ...rest] = decoded?.split('|') ?? [];
  if (!discoveredAt || !id || rest.length > 0 || Number.isNaN(Date.parse(discoveredAt))) throw new InvalidCursorError();
  return { discoveredAt, id };
}

// -- DTO mapping ------------------------------------------------------------

export function toItemDto(item: StoredItem): BriefItemDto {
  const source = describeBriefSource(item.sourceKey);
  return {
    id: item.id,
    url: item.url,
    title: item.title,
    sourceKey: item.sourceKey,
    sourceLabel: source.label,
    sourceGroup: source.group,
    publishedAt: item.publishedAt,
    discoveredAt: item.discoveredAt,
    category: item.category,
    summary: item.summary,
    whyItMatters: item.whyItMatters,
    evidence: item.evidence,
    maturity: item.maturity,
    novelty: item.novelty,
    relevance: item.relevance,
    repoUrl: item.repoUrl,
    license: item.license,
    benchmark: item.benchmark,
  };
}

export function toIssueDto(issue: IssueRecord): BriefIssueDto {
  return {
    date: issue.date,
    headline: issue.headline,
    summary: issue.summary,
    publishedAt: issue.publishedAt ?? issue.date,
    items: issue.items.map(toItemDto),
    recommendations: issue.recommendations.map((rec) => ({
      rank: rec.rank,
      title: rec.title,
      rationale: rec.rationale,
      itemIds: rec.itemIds,
    })),
  };
}

// -- reads ------------------------------------------------------------------

export interface AiBriefReads {
  latest(): Promise<BriefIssueDto | null>;
  issueByDate(date: string): Promise<BriefIssueDto | null>;
  issues(query: { cursor?: string; limit?: number }): Promise<BriefIssueListDto>;
  library(query: BriefLibraryQuery): Promise<BriefLibraryDto>;
}

export function createAiBriefReads(deps: { repo: AiBriefRepository; env: Env }): AiBriefReads {
  const { repo, env } = deps;

  /** `key` is everything after the version token. */
  const cached = async <T>(key: string, load: () => Promise<T>): Promise<T> => {
    const version = await getCacheVersion(env, AI_BRIEF_VERSION_KEY);
    return getOrSetCached(env, `ai-brief:${version}:${key}`, load, CACHE_TTL);
  };

  return {
    latest: () =>
      cached('latest', async () => {
        const issue = await repo.latestPublishedIssue();
        return issue ? toIssueDto(issue) : null;
      }),

    issueByDate: (date) =>
      cached(`issue:${date}`, async () => {
        const issue = await repo.publishedIssueByDate(date);
        return issue ? toIssueDto(issue) : null;
      }),

    issues: async ({ cursor, limit }) => {
      const size = limitParam(limit, ISSUES_DEFAULT_LIMIT, ISSUES_MAX_LIMIT);
      const before = cursor ? decodeIssueCursor(cursor) : null;
      return cached(`issues:${before ?? ''}:${size}`, async () => {
        const rows = await repo.listPublishedIssues(before, size + 1);
        const page = rows.slice(0, size);
        return {
          issues: page,
          nextCursor: rows.length > size ? encodeIssueCursor(page[page.length - 1]!.date) : null,
        };
      });
    },

    library: async ({ q, category, cursor, limit }) => {
      const size = limitParam(limit, LIBRARY_DEFAULT_LIMIT, LIBRARY_MAX_LIMIT);
      const after = cursor ? decodeLibraryCursor(cursor) : null;
      const text = q?.trim().slice(0, MAX_QUERY_CHARS) || undefined;
      const key = `library:${category ?? ''}:${size}:${cursor ?? ''}:${text ? encodeURIComponent(text.toLowerCase()) : ''}`;
      return cached(key, async () => {
        const rows = await repo.searchLibrary({ q: text, category, after, limit: size + 1 });
        const page = rows.slice(0, size);
        return {
          items: page.map(toItemDto),
          nextCursor: rows.length > size ? encodeLibraryCursor(page[page.length - 1]!) : null,
        };
      });
    },
  };
}

/** The reads over the real database: what the routes are handed. */
export function aiBriefReadsFor(env: Env, db: Db): AiBriefReads {
  return createAiBriefReads({ repo: new AiBriefDbRepository(db), env });
}
