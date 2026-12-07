/**
 * The superadmin directory lists' paging and search — one reading of `?q=`,
 * `?limit=` and `?offset=` for both the workspace and the user directory.
 */
import { sql, type SQL } from 'drizzle-orm';
import { limitParam, offsetParam } from '../../domain/shared/boundedInt';
import { escapeLikePattern } from '../../infrastructure/database/likePattern';

/** The historical (and maximum) page: the directories always returned up to 500 rows. */
export const ADMIN_DIRECTORY_MAX_ROWS = 500;

export interface AdminDirectoryPage {
  /** Trimmed search text; '' = no filter. */
  q: string;
  limit: number;
  offset: number;
}

export function adminDirectoryPageFrom(query: { q?: string | null; limit?: string | null; offset?: string | null }): AdminDirectoryPage {
  return {
    q: (query.q ?? '').trim().slice(0, 200),
    limit: limitParam(query.limit, ADMIN_DIRECTORY_MAX_ROWS, ADMIN_DIRECTORY_MAX_ROWS),
    offset: offsetParam(query.offset),
  };
}

/** `%text%` with LIKE metacharacters escaped, so the operator's text matches itself. */
export function containsPattern(q: string): string {
  return `%${escapeLikePattern(q)}%`;
}

/** `TRUE` when there is no search, else the caller's match clause (given the ILIKE pattern and the raw text, for an exact id match). */
export function searchClause(page: AdminDirectoryPage, match: (pattern: string, q: string) => SQL): SQL {
  return page.q ? match(containsPattern(page.q), page.q) : sql`TRUE`;
}

/** A page of a directory and the total matching rows (for the pager). */
export interface AdminDirectoryResult<T> {
  rows: T[];
  total: number;
}

/** Strip the `COUNT(*) OVER ()` column a directory query adds, reading it as the total. */
export function withTotal<T extends { totalCount?: number | string | null }>(rows: readonly T[]): { rows: Omit<T, 'totalCount'>[]; total: number } {
  const total = Number(rows[0]?.totalCount ?? rows.length);
  return { rows: rows.map(({ totalCount: _total, ...rest }) => rest), total };
}
