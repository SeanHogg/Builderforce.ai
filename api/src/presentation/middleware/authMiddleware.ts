import { MiddlewareHandler, type Context } from 'hono';
import type { HonoEnv } from '../../env';
import { TenantRole, hasMinRole, roleRefusalFields } from '../../domain/shared/types';
import { UnauthorizedError, ForbiddenError } from '../../domain/shared/errors';
import { verifyJwt } from '../../infrastructure/auth/JwtService';
import { resolveSegment } from '../../infrastructure/auth/segmentResolver';
import { buildDatabase } from '../../infrastructure/database/connection';
import { checkTermsAcceptance } from '../../application/legal/termsAcceptance';
import { resolveActiveToken, sessionVersionOf } from '../../application/auth/sessionRevocation';
import { effectiveTenantRole, resolveTenantMembership } from '../../application/auth/tenantMembership';
import { background } from './background';
import { parseMachineSubject } from '../../infrastructure/auth/machineSubject';
import type { TransitionActorInput } from '../../application/task/taskLifecycle';
import { updateRequestScope } from '../../application/shared/requestScope';
import { isDeviceClient } from '@builderforce/creation-canvas-contract';
import { audienceAllowsPath } from '../../application/auth/scopedTokenAudiences';
import { assertLiveEditorKey } from '../../application/llm/editorKeyGate';

/**
 * JWT authentication middleware.
 *
 * Reads `Authorization: Bearer <token>`, verifies it, and injects
 * `userId`, `tenantId`, and `role` into Hono context variables.
 *
 * Apply to any route that requires a logged-in user.
 *
 * PERFORMANCE — this runs on every authenticated request, so its shape matters:
 *   - ONE `Db` is built per request and reused (it used to be built four times).
 *   - The session-version check and the token/session revocation check are
 *     INDEPENDENT reads, so they are issued in parallel rather than in sequence.
 *   - The token and its session come back in a single LEFT JOIN
 *     (`findActiveToken`) instead of two sequential selects.
 *   - `last_seen_at` writes are throttled to once a minute and moved off the
 *     critical path.
 *   - Terms acceptance is served from the read-through cache and invalidated by
 *     the accept/publish paths.
 *   - Tenant membership is RE-CHECKED on every request (the token's `tid`/`role`
 *     used to be trusted for its whole lifetime), through the same cached resolver
 *     the LLM gateway uses, in the same parallel wave — no added sequential latency,
 *     zero round trips warm.
 *
 * Worst case is now two parallel reads plus an in-isolate segment lookup, against
 * the seven sequential round-trips — two of them writes — it replaced.
 */
export const authMiddleware: MiddlewareHandler<HonoEnv> = async (c, next) => {
  // If the emulation middleware already populated userId/tenantId/role (via
  // X-Emulation-Token), skip standard JWT verification — the emulation context
  // is already set and the write-block enforcement has already run.
  if (c.get('isEmulation')) {
    await next();
    return;
  }

  // WebSocket endpoints (and some clients) may send auth via ?token= rather
  // than via Authorization header. Support both for compatibility.
  const header = c.req.header('Authorization') ?? '';
  const tokenParam = c.req.query('token');
  const token = header.startsWith('Bearer ') ? header.slice(7) : tokenParam;

  if (!token) {
    throw new UnauthorizedError('Missing or malformed Authorization header');
  }

  // Idempotent within a request: routers stacked on one prefix each mount this
  // middleware, so one request used to re-verify the JWT and re-run the
  // revocation/membership/terms reads once per mount. authMiddleware takes no
  // options, so an earlier pass with the SAME token is an equivalent result; a
  // different token (or none recorded) still runs the full contract.
  if (c.get('authenticatedToken') === token) {
    await next();
    return;
  }

  let payload;
  try {
    // The ONLY verifier call that opts in to scoped (`aud`) tokens; every other verifier
    // refuses them (SEC-G017).
    payload = await verifyJwt(token, c.env.JWT_SECRET, { allowAudience: true });
  } catch {
    throw new UnauthorizedError('Invalid or expired token');
  }

  // An audience-bound (scoped) token reaches only the (method, path) pairs its audience lists.
  // Checked before any read: a token that may not be here should cost nothing. A token
  // without `aud` skips this entirely.
  if (payload.aud != null && !audienceAllowsPath(String(payload.aud), c.req.method, c.req.path)) {
    return c.json({ error: 'This token is not valid for this endpoint', code: 'token_audience_forbidden' }, 403);
  }

  // ONE connection for the whole request — later middleware (requirePermission)
  // and route handlers read it off the context instead of opening their own.
  const db = buildDatabase(c.env);
  c.set('db', db);

  // A scoped token minted from an editor session carries that session's key id: revoking the
  // key (including VS Code sign-out) must kill every scoped copy of it, not just future mints.
  if (payload.aud != null && payload.kid) {
    const gate = await assertLiveEditorKey(db, { keyId: payload.kid, userId: payload.sub, missingKey: 'allow' });
    if (!gate.ok) return c.json({ error: gate.message }, gate.status);
  }

  // Machine tokens (sub `agentHost:<id>`) are minted server-to-server
  // and intentionally have no `authTokens`/session row — their userId FK would not
  // resolve to a real user. Skip the jti-revocation and terms checks for them; they are
  // already bounded by a short TTL and gated on an active API key. Decoded through the
  // ONE machine-subject parser so every consumer agrees on which subs are machines.
  const machineActor = parseMachineSubject(payload.sub);
  const isMachineToken = machineActor !== null;
  const checksSessionVersion = typeof payload.sv === 'number';
  const checksRevocation = !!payload.jti && !isMachineToken;
  // Machine tokens have no tenant_members row (same exemption the gateway makes); a
  // token with no workspace is refused below before membership could mean anything.
  const checksMembership = !isMachineToken && payload.tid != null;

  // All three reads are independent — issue them together rather than one after the
  // other. All are served from the read-through cache (see `application/auth/
  // sessionRevocation` and `application/auth/tenantMembership`), so a polling client
  // does not wake Postgres on every request.
  const [sessionVersion, activeToken, membership] = await Promise.all([
    checksSessionVersion ? sessionVersionOf(c.env, db, payload.sub) : Promise.resolve(null),
    // Served from the cached live-token verdict — see `resolveActiveToken`.
    checksRevocation ? resolveActiveToken(c.env, db, payload.sub, payload.jti!) : Promise.resolve(null),
    checksMembership ? resolveTenantMembership(c.env, () => db, payload.tid, payload.sub) : Promise.resolve(null),
  ]);

  // session_version check — if the JWT carries an `sv` claim, verify it matches
  // the current value in the DB. Force-logout increments this counter, instantly
  // invalidating all existing tokens for the user without needing a blocklist.
  if (checksSessionVersion) {
    if (sessionVersion == null || sessionVersion > (payload.sv as number)) {
      throw new UnauthorizedError('Session has been invalidated — please log in again');
    }
  }

  if (activeToken) {
    background(c, activeToken.writes);
    c.set('tokenJti', payload.jti!);
  }

  if (payload.tid == null) {
    throw new UnauthorizedError('This endpoint requires a workspace token; please select a workspace first');
  }

  // A member who was removed (or deactivated) loses the workspace on the next request
  // the cache allows — the same 401 a revoked session gets, so every client already
  // handles it by re-selecting a workspace.
  if (checksMembership && !membership) {
    throw new UnauthorizedError('Workspace access has been revoked — please select a workspace again');
  }
  // A demotion bites immediately; a promotion never silently elevates an issued token.
  const role = membership ? effectiveTenantRole(payload.role, membership.role) : payload.role;

  // A platform service account (the QA agent, AUTH-G025) is flagged for person-only behaviour
  // (journey capture). Its terms exemption lives in `checkTermsAcceptance`, shared with the web gates.
  if (membership?.isService === true) c.set('serviceAccount', true);
  if (!isMachineToken) {
    const terms = await checkTermsAcceptance(db, payload.sub, c.env);
    if (terms.needsAcceptance) {
      return c.json({
        error: 'Terms acceptance required',
        code: 'TERMS_ACCEPTANCE_REQUIRED',
        requiredVersion: terms.requiredVersion,
        acceptedVersion: terms.acceptedVersion,
      }, 428);
    }
  }

  c.set('userId',   payload.sub);
  c.set('tenantId', payload.tid);
  c.set('role',     role);
  // Machine callers keep `userId` (every tenant-scoped read still needs a subject) but
  // ALSO publish their machine identity, so a write that records WHO did something can
  // tell an on-prem agent host from a person instead of filing it under a fake user id.
  if (machineActor) c.set('machineActor', machineActor);
  // …and a cloud agent replaying a route as itself publishes the agent it acts as, so a
  // write can credit the agent rather than the ref parked in `sub`.
  if (payload.agt) c.set('agentActorRef', payload.agt);
  if (isDeviceClient(payload.src)) c.set('clientSurface', payload.src);
  if (payload.kid) c.set('apiKeyId', payload.kid);
  if (payload.aud != null) c.set('tokenAudience', String(payload.aud));
  updateRequestScope({ tenantId: payload.tid, userId: payload.sub });
  if (payload.sid) c.set('sessionId', payload.sid);

  // Resolve the active segment (the isolation tier below the tenant). For a
  // 'single' tenant this is its default segment; for a 'segmented' tenant the
  // token's account/company claims map to the end-client segment. This is the
  // sole entry point that establishes (tenantId, segmentId) request scope.
  // `resolveSegment` serves this from a bounded, TTL'd in-isolate map, so it is
  // usually free.
  c.set('segmentId', await resolveSegment(db, payload.tid, { accountId: payload.acct, companyId: payload.co }, c.env));
  // Set last, so a pass that threw or answered 428 never marks the request verified.
  c.set('authenticatedToken', token);

  await next();
};

/**
 * Auth when there IS auth, and no failure when there is not.
 *
 * For a read whose answer is *narrower* without a workspace rather than
 * forbidden — the team roster is the case this exists for: signed in it is your
 * team, signed out it is the always-on seats, locked. One endpoint answering both
 * is what lets the shell be the same surface for both visitors (PRD 21 §0);
 * two endpoints would be two rosters, which §4.1 exists to prevent.
 *
 * Delegates to {@link authMiddleware} rather than re-deriving the token rules —
 * revocation, session-version and segment resolution all still apply to a caller
 * who DOES present a token. Only the rejection is swallowed, so a handler behind
 * this must treat `tenantId` as possibly absent.
 */
export const optionalAuthMiddleware: MiddlewareHandler<HonoEnv> = async (c, next) => {
  try {
    // `authMiddleware` does no work after its own `next()`, so handing it a no-op
    // and continuing here runs its full contract exactly once.
    await authMiddleware(c, async () => {});
  } catch (err) {
    // Anything that is not "you are not signed in" is a real failure and must
    // keep its status — an expired token is still just an anonymous caller, but
    // a database error is not.
    if (!(err instanceof UnauthorizedError)) throw err;
  }
  await next();
};

/**
 * Predicate: does the request's caller hold MANAGER role or higher? The one
 * spelling of the manager gate — use in a route body where `requireRole` (which
 * throws) isn't the right shape, e.g. a per-field or "own-or-manager" check.
 * Takes any context that can answer `get('role')`, so a router whose env extends
 * `HonoEnv` passes its own context without a cast.
 */
export function isManager(c: { get(key: 'role'): unknown }): boolean {
  return hasMinRole(c.get('role') as TenantRole, TenantRole.MANAGER);
}

/**
 * The request's caller as a lifecycle ACTOR — the one place a route turns "who is
 * authenticated" into "who did this".
 *
 * A machine caller's `userId` is its service subject (`agentHost:5`), not a person, so
 * handing it to a writer as `actorUserId` files an agent's work under a user id that
 * does not exist. This returns the machine identity instead when there is one, and the
 * plain user id otherwise — so `resolveTransitionActor` can classify it correctly
 * without every route re-learning the token shapes.
 */
export function requestActor(c: Context<HonoEnv>): TransitionActorInput {
  // Agent identities are returned WITHOUT a user id, deliberately: a cloud agent's
  // replay carries its own ref in `sub`, and letting that through as `actorUserId`
  // would take the human branch and re-create the bug this exists to close.
  const agentRef = c.get('agentActorRef');
  if (agentRef) return { actorAgentRef: agentRef };

  const machine = c.get('machineActor');
  if (machine) return { actorAgentHostId: machine.agentHostId };

  return { actorUserId: c.get('userId') ?? null };
}

/**
 * Role-gating middleware factory.
 *
 * Usage:
 *   router.delete('/:id', authMiddleware, requireRole(TenantRole.MANAGER), handler)
 *
 * Generic over the router's env so a router that EXTENDS `HonoEnv` (extra
 * bindings such as `AGENT_HOST_RELAY`, extra variables) takes the gate as-is —
 * a `MiddlewareHandler<HonoEnv>` is not assignable there, which is what used to
 * force an `as never` onto every such call site. It only reads `role`, which
 * every `E extends HonoEnv` carries.
 */
export function requireRole<E extends HonoEnv = HonoEnv>(minimum: TenantRole): MiddlewareHandler<E> {
  return async (c, next) => {
    const role = c.get('role') as TenantRole;
    if (!hasMinRole(role, minimum)) {
      // The code and the required role ride on the 403 (`errorResponseBody` passes both through),
      // so a client tells a role refusal by its code, never by this English sentence.
      throw Object.assign(new ForbiddenError(`Requires at least '${minimum}' role, caller has '${role}'`), roleRefusalFields(minimum));
    }
    await next();
  };
}
