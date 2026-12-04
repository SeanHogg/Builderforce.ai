/**
 * Typed client for the PUBLIC Daily AI Brief API (`/api/ai-brief/*`). The wire
 * contract (routes, DTOs) is `@builderforce/ai-brief-contract`; nothing here
 * re-declares a shape or a path.
 *
 * One client for two runtimes. The pages render the issue ON THE SERVER (so a
 * crawler gets the text) where `apiRequest` cannot run — it reads localStorage
 * and cookies — and the teaser, archive and library read from the BROWSER through
 * the shared transport. Both go through `getJson`, so the contract below holds
 * for either:
 *
 *   - 404 resolves to `null` (no issue yet / no such date) — an answer, not a fault;
 *   - every other failure THROWS with the path and status in the message, so a
 *     caller decides what an absent brief means after the failure is reported.
 */

import {
  AI_BRIEF_ROUTES,
  type BriefIssueDto,
  type BriefIssueListDto,
  type BriefLibraryDto,
  type BriefLibraryQuery,
} from '@builderforce/ai-brief-contract';
import { ApiRequestError, apiRequest } from './apiClient';
import { API_ORIGIN } from './apiOrigin';

/** Seconds a server render may reuse a response. The API's own version-token cache is the real freshness gate. */
const SERVER_REVALIDATE_SECONDS = 300;

/** `?a=1&b=2` from the defined, non-empty entries; '' when there are none. */
export function briefQueryString(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

async function serverGet<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_ORIGIN}${path}`, { next: { revalidate: SERVER_REVALIDATE_SECONDS } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`AI brief request ${path} failed with ${res.status}`);
  return (await res.json()) as T;
}

async function browserGet<T>(path: string): Promise<T | null> {
  try {
    return await apiRequest<T>(path, { auth: 'none', expectedErrors: [404] });
  } catch (caught) {
    if (caught instanceof ApiRequestError && caught.status === 404) return null;
    throw caught;
  }
}

const getJson = <T>(path: string): Promise<T | null> =>
  typeof window === 'undefined' ? serverGet<T>(path) : browserGet<T>(path);

/** The newest published issue, or null when none exists yet. */
export const getLatestBrief = (): Promise<BriefIssueDto | null> =>
  getJson<BriefIssueDto>(AI_BRIEF_ROUTES.latest);

/** One issue by `YYYY-MM-DD`, or null when that date has no issue. */
export const getBrief = (date: string): Promise<BriefIssueDto | null> =>
  getJson<BriefIssueDto>(AI_BRIEF_ROUTES.issue(date));

/** Recent issues, newest first; pass the previous page's `nextCursor` for the next. */
export async function listBriefs(cursor?: string, limit?: number): Promise<BriefIssueListDto> {
  const list = await getJson<BriefIssueListDto>(`${AI_BRIEF_ROUTES.issues}${briefQueryString({ cursor, limit })}`);
  return list ?? { issues: [], nextCursor: null };
}

/** Full-text + category search over every assessed discovery. */
export async function searchBriefLibrary(query: BriefLibraryQuery | string): Promise<BriefLibraryDto> {
  const q: BriefLibraryQuery = typeof query === 'string' ? { q: query } : query;
  const page = await getJson<BriefLibraryDto>(
    `${AI_BRIEF_ROUTES.library}${briefQueryString({ q: q.q?.trim(), category: q.category, cursor: q.cursor, limit: q.limit })}`,
  );
  return page ?? { items: [], nextCursor: null };
}
