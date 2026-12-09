/**
 * Shared authentication middleware for the Builderforce worker (H9).
 *
 * The worker's data routes (projects, files, datasets, training, agents) sit at
 * `worker.builderforce.ai` behind only permissive CORS and previously enforced NO
 * authentication — any caller who knew a `projectId` could read/write/delete its R2
 * files and rows over the open internet. The frontend already sends the logged-in
 * user's session token as `Authorization: Bearer <jwt>` (see frontend getAuthHeaders);
 * the worker simply ignored it. This middleware verifies that token so only an
 * authenticated caller reaches the data routes.
 *
 * The token is the SAME HS256 (HMAC-SHA-256) JWT the api issues (JwtService.signJwt,
 * signed with JWT_SECRET). We verify it here with Web Crypto — no dependency, no
 * network hop — through `@builderforce/hs256-jwt`, the ONE verifier JwtService itself
 * uses, so the two can never drift. The worker must be given the SAME `JWT_SECRET` as the api
 * (`wrangler secret put JWT_SECRET` in the worker/ dir); if it is unset the middleware
 * FAILS CLOSED (503) rather than allowing an auth bypass.
 *
 * REVOCATION. A signature check cannot see a sign-out, a force-logout or an admin
 * revoke: the api records those against the token's `jti`, and this worker has no
 * session store. So after the signature passes, a token that carries a `jti` is
 * introspected against the api (`lib/sessionIntrospection.ts`), with the verdict
 * cached in the api's OWN KV namespace so the api's revoke path invalidates it.
 * A revoked token is refused (401); an api that cannot answer fails CLOSED (503),
 * because "unknown" is not "live". Tokens WITHOUT a jti keep the signature-only
 * acceptance ONLY for a machine subject (`agentHost:*`); a jti-less token for any other
 * subject, or any token carrying a `typ` claim, is refused — the api makes the same exception for its machine tokens
 * (`agentHost:<id>`), which are minted server-to-server, are not revocable per token
 * (no authTokens row; the api skips the revocation lookup for them), and are bounded by
 * a short TTL and an active API key.
 *
 * Ownership note: the worker's `projects` table has no real per-tenant owner model
 * (rows are created with `owner_id='anonymous'`), so this gate authenticates the
 * caller as a valid session but cannot enforce per-project ownership against that
 * table. Requiring a valid session is the correct, complete fix for THIS surface; the
 * tenant-scoped file store with true ownership checks is the api's `workspaceStore`
 * (`/api/ide/projects/:id/files`), which the frontend uses when NEXT_PUBLIC_WORKER_URL
 * is unset.
 */
import type { MiddlewareHandler } from 'hono';
import { verifyHs256 } from '@builderforce/hs256-jwt';
// The machine-subject prefix is owned by the shared package (the api's machineSubject.ts builds on it too).
import { isMachineSubject } from '@builderforce/session-introspection';
import { introspectSession, type SessionIntrospectionEnv } from './sessionIntrospection';
import { reportWorkerError, type WorkerErrorReportEnv } from './reportWorkerError';

/** Bindings every worker route already carries plus the shared JWT signing secret. */
export interface WorkerAuthBindings extends SessionIntrospectionEnv, WorkerErrorReportEnv {
  JWT_SECRET?: string;
}

interface WorkerJwtPayload {
  sub?: string;
  tid?: number;
  exp: number;
  jti?: string;
  aud?: unknown;
  /** Present only on the API's opaque capability tokens (install, runner, export…). */
  typ?: unknown;
}

/** The API's session token, verified by the SAME implementation the API uses
 *  (`@builderforce/hs256-jwt`): signature first, then `exp`, then `nbf`. */
async function verifySessionToken(token: string, secret: string): Promise<WorkerJwtPayload | null> {
  try {
    const verdict = await verifyHs256<WorkerJwtPayload & { exp: number }>(token, secret);
    if (!verdict.ok) return null;
    // Deny by default (SEC-G017): an audience-bound (scoped) token is never a session here.
    if (verdict.claims.aud !== undefined && verdict.claims.aud !== null) return null;
    // AUTH-G023: a `typ` claim marks an opaque capability token (an extension install
    // token handed to a vendor, a runner token …). Those are never sessions.
    if (verdict.claims.typ !== undefined && verdict.claims.typ !== null) return null;
    return verdict.claims;
  } catch {
    return null;
  }
}

/**
 * Hono middleware: require a valid, un-revoked Bearer session token. 503 if the
 * server has no JWT_SECRET configured or the api cannot confirm the session (fail
 * closed); 401 on a missing/invalid/expired/revoked token.
 */
export const requireAuth: MiddlewareHandler<{ Bindings: WorkerAuthBindings }> = async (c, next) => {
  const secret = c.env.JWT_SECRET;
  if (!secret) {
    console.error('[worker:auth] JWT_SECRET is not configured — refusing request (fail closed). Set it with: wrangler secret put JWT_SECRET (in worker/).');
    return c.json({ error: 'Server authentication is not configured' }, 503);
  }
  const authz = c.req.header('Authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(authz);
  if (!match) return c.json({ error: 'Unauthorized' }, 401);
  const token = match[1].trim();
  const payload = await verifySessionToken(token, secret);
  if (!payload?.sub) return c.json({ error: 'Unauthorized' }, 401);

  // No jti → signature-only, but ONLY for a machine subject (`agentHost:*`), exactly the
  // exception the api makes. Every real session token carries a jti (signJwt always
  // mints one), so a jti-less token for any other subject is an opaque token that was
  // never a session (AUTH-G023) — refuse it.
  if (!payload.jti && !isMachineSubject(payload.sub)) return c.json({ error: 'Unauthorized' }, 401);

  // A jti-bearing token is a revocable session token: ask the api whether it is
  // still live.
  if (payload.jti) {
    let verdict;
    try {
      verdict = await introspectSession(c.env, token, payload.jti);
    } catch (error) {
      // Durable, not a log line: a 503 here means every session-bearing request to
      // this worker is being refused, and that has to be answerable after the fact.
      await reportWorkerError(c.env, {
        source: 'worker:auth',
        operation: 'session-introspection',
        error,
        context: { outcome: 'fail-closed-503', jti: payload.jti },
      });
      return c.json({ error: 'Session check unavailable' }, 503);
    }
    if (!verdict.active) return c.json({ error: 'Unauthorized' }, 401);
  }

  await next();
};
