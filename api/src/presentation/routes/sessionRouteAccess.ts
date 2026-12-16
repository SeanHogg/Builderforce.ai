/**
 * THE `/:id` preamble of a creation-session route: a malformed id, a board the caller cannot see and a
 * role below `minimum` are all `null`, which the route answers with ONE 404 ({@link SESSION_NOT_EDITABLE})
 * so an id cannot be probed. The check itself is `requireSessionRole` (`sessionAccess.ts`): this adds only
 * the route's id parse and the context reads, so no route re-implements either.
 */
import type { Context } from 'hono';
import type { Db } from '../../infrastructure/database/connection';
import type { Env, HonoEnv } from '../../env';
import { requireSessionRole, type SessionAccess, type SessionRole } from '../../application/creation/sessionAccess';
import { CREATION_UUID_RE } from '../../application/creation/creationGraphWriter';

/** The one answer for "no such board", "not yours" and "your role cannot do this". */
export const SESSION_NOT_EDITABLE = { error: 'Session not found or not editable' } as const;

/**
 * The session the route's `:id` names, when the caller's board role is at least `minimum`; otherwise null.
 * `c.env` makes a READ's board-role grant a cache hit; editor-and-above reads it fresh (`grantReadFor`).
 */
export function requireRouteSession(db: Db, c: Context<HonoEnv>, minimum: SessionRole): Promise<SessionAccess | null> {
  const sessionId = c.req.param('id') ?? '';
  if (!CREATION_UUID_RE.test(sessionId)) return Promise.resolve(null);
  return requireSessionRole(db, sessionId, c.get('tenantId') as number, c.get('userId') as string, minimum, c.env as Env);
}
