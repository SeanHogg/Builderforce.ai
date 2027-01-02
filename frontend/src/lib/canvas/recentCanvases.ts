/**
 * THE WAY BACK TO A BOARD: the one this browser had open last, and the workspace's recent ones, so the switcher and the shell can
 * offer it without the person remembering a name or an id. Read through `lib/pendingWork`, the one answer to "what was I working on?".
 */
import { creationSessionsApi, type CreationSessionSummary } from '@/lib/builderforceApi';
import { givenBoardName } from '@builderforce/creation-canvas-contract';
import { getStoredTenant } from '@/lib/auth';
import { getOrSetClientCached, invalidateClientCache } from '@/infrastructure/http/readThrough';
import { readLocalJson, writeLocalJson } from '../storage';

/**
 * Both the last-canvas pointer and the recent-canvas cache are keyed by TENANT.
 *
 * Switching workspace is an identity change, not a filter: a canvas belongs to
 * exactly one tenant, so an unscoped pointer would offer the previous
 * workspace's board — a dead link at best, and one workspace's canvas title
 * shown inside another at worst. Account-less drafts are deliberately NOT scoped;
 * they predate any tenant and are claimed into whichever one signs in.
 */
const LAST_CANVAS_PREFIX = 'builderforce:create:last:';

/** The tenant these per-workspace reads and writes belong to. */
function scopeKey(): string {
  return getStoredTenant()?.id ?? 'none';
}
/** Server sessions change on the user's own edits, so this is a short read-through
 *  window that collapses the switcher + library + bridge mounting together into
 *  one request — not a durable cache. */
const RECENT_TTL_MS = 30_000;

export interface LastCanvas {
  sessionId: string;
  title: string;
}

export function rememberLastCanvas(sessionId: string, title: string): void {
  // Private mode / quota / the server — the switcher still lists server sessions.
  writeLocalJson(`${LAST_CANVAS_PREFIX}${scopeKey()}`, { sessionId, title } satisfies LastCanvas);
}

export function readLastCanvas(): LastCanvas | null {
  const parsed = readLocalJson<Partial<LastCanvas>>(`${LAST_CANVAS_PREFIX}${scopeKey()}`);
  if (!parsed || typeof parsed.sessionId !== 'string' || typeof parsed.title !== 'string') return null;
  return { sessionId: parsed.sessionId, title: parsed.title };
}

// ---------------------------------------------------------------------------
// Recent server canvases (shared read-through, so the switcher, the library and
// the resume bridge mounting together cost ONE request)
// ---------------------------------------------------------------------------

const RECENT_CACHE_PREFIX = 'canvas:recent:';

export function invalidateRecentCanvases(): void {
  invalidateClientCache(RECENT_CACHE_PREFIX);
}

/** `projectId` scopes the read (tied sessions + unfiled, per GET /creation-sessions);
 *  omit or pass `null` for the tenant-wide, unfiltered list. A session nobody named has the title ''. */
export function fetchRecentCanvases(projectId?: number | null): Promise<CreationSessionSummary[]> {
  const tenant = scopeKey();
  return getOrSetClientCached(`${RECENT_CACHE_PREFIX}${tenant}:${projectId ?? 'all'}`, () => creationSessionsApi.list('active', projectId)
    .then((result) => {
      const sessions = result.sessions.map((session) => ({ ...session, title: givenBoardName(session.title) ?? '' })).sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
      return sessions;
    })
    // A failed read must not pin an empty list for the whole window.
    .catch(() => [] as CreationSessionSummary[]), { ttlMs: RECENT_TTL_MS });
}
