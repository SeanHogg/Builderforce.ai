/**
 * Run-scoped capability tokens for the managed containers that call the API back
 * (the QA runner, the Stage Sandbox) — AUTH-G024.
 *
 * Same pattern as `application/replay/pageRunnerTokens.ts`: an OPAQUE JWT per run that
 * names exactly the run it may act on (`rid`) and the tenant it belongs to (`xt`), with
 * an expiry (one hour unless a run needs longer) and NO `sub`/`tid`/`jti`, so `authMiddleware` can never take it for
 * a user (it has no workspace) and every session verifier refuses it. These containers
 * used to be handed a `signJwt` token whose `sub` was `claw:*`: `authMiddleware` read
 * that as a user — membership, revocation, terms — and refused it.
 *
 * The token authorises nothing by itself. `presentation/middleware/containerRunAuth.ts`
 * accepts it ONLY on the container-facing endpoints of the router that opts in, and
 * only for the run it names.
 */

import type { Env } from '../../env';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import { signOpaqueJwt, verifyOpaqueJwt } from '../../infrastructure/auth/JwtService';
import { resolveSegment } from '../../infrastructure/auth/segmentResolver';
import { updateRequestScope } from '../shared/requestScope';

const TOKEN_TTL_SECONDS = 60 * 60;

export const QA_RUNNER_TOKEN_TYPE = 'qa-runner';
export const STAGE_SANDBOX_TOKEN_TYPE = 'stage-sandbox-runner';

export interface ContainerRunClaims {
  typ: string;
  /** Tenant — NOT `tid`, so the user auth middleware never accepts this token. */
  xt: number;
  /** The one run (exploration id / sandbox run id) this token may act on. */
  rid: string;
  iat: number;
  exp: number;
}

/** What a route module's scope check sees of one request made with a run token. */
export interface ContainerRunRequest {
  method: string;
  path: string;
  claims: ContainerRunClaims;
  db: Db;
  /** The JSON body (Hono caches it, so the handler's own read still works). */
  readJson: () => Promise<unknown>;
}

export function mintContainerRunToken(
  env: Env,
  typ: string,
  input: { tenantId: number; runId: string; /** Lifetime; defaults to one hour. */ ttlSeconds?: number },
  now: Date = new Date(),
): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  const claims: ContainerRunClaims = { typ, xt: input.tenantId, rid: input.runId, iat, exp: iat + (input.ttlSeconds ?? TOKEN_TTL_SECONDS) };
  return signOpaqueJwt({ ...claims }, env.JWT_SECRET);
}

/**
 * THE one reader of a typed opaque capability token (`typ`) from an `Authorization`
 * header: bearer parse, signature + expiry, then `typ`. Null — never a throw — when the
 * header is not one (absent, malformed, forged, expired, another token type); each caller
 * (the run-token gate, the replay runners) decides what a null means and what to throw.
 * Claim SHAPE (`xt`, `rid`, `eid` …) stays the caller's to check.
 */
export async function readTypedOpaqueToken<T extends { typ: string; exp: number }>(
  env: Env,
  authorization: string | undefined,
  typ: string,
): Promise<T | null> {
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (!token) return null;
  let claims: T;
  try {
    claims = await verifyOpaqueJwt<T>(token, env.JWT_SECRET);
  } catch {
    return null;
  }
  return claims.typ === typ ? claims : null;
}

/**
 * The claims of a `typ` run token in an `Authorization` header, or null when the header
 * is not one. Null — never a throw — because the caller falls through to the session
 * gate, which owns the refusal.
 */
export async function readContainerRunToken(
  env: Env,
  authorization: string | undefined,
  typ: string,
): Promise<ContainerRunClaims | null> {
  const claims = await readTypedOpaqueToken<ContainerRunClaims>(env, authorization, typ);
  if (!claims || !Number.isInteger(claims.xt) || typeof claims.rid !== 'string' || !claims.rid) return null;
  return claims;
}

/** What {@link admitContainerRun} decided about one request to a run-token gate. */
export type ContainerRunAdmission =
  | { kind: 'no_token' }
  | { kind: 'forbidden' }
  | { kind: 'admitted'; claims: ContainerRunClaims; db: Db; segmentId: string };

/**
 * The run-token gate's decision for one request, so the middleware
 * (`presentation/middleware/containerRunAuth.ts`) never touches the database itself:
 *
 *   - `no_token`: the header is not a `typ` run token — the caller decides (session or 401);
 *   - `forbidden`: it is one, but `authorize` says the request does not name its run;
 *   - `admitted`: the request is scoped to the token's tenant, with its db and Segment.
 */
export async function admitContainerRun(
  env: Env,
  input: {
    typ: string;
    authorization: string | undefined;
    method: string;
    path: string;
    readJson: () => Promise<unknown>;
    authorize: (req: ContainerRunRequest) => Promise<boolean>;
  },
): Promise<ContainerRunAdmission> {
  const claims = await readContainerRunToken(env, input.authorization, input.typ);
  if (!claims) return { kind: 'no_token' };

  const db = buildDatabase(env);
  const allowed = await input.authorize({ method: input.method, path: input.path, claims, db, readJson: input.readJson });
  if (!allowed) return { kind: 'forbidden' };

  updateRequestScope({ tenantId: claims.xt });
  const segmentId = await resolveSegment(db, claims.xt, {}, env);
  return { kind: 'admitted', claims, db, segmentId };
}
