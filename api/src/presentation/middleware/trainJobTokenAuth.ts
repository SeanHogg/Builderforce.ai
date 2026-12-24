/**
 * The notebook executor's job-token gate (application/training/trainJobToken.ts).
 *
 * Built on the shared run-token admission (`admitContainerRun`), so the token is verified,
 * scope-checked and attributed exactly as every other run token is. A request bearing a train
 * job token is admitted only where `trainJobTokenAuthorizer` says its endpoint and job match —
 * otherwise 403. A request without one goes to the session gate unchanged (or is refused, for
 * an endpoint that is the notebook's alone).
 *
 * The token is read from `Authorization: Bearer <token>` ONLY — never from the query string, where
 * it would land in access logs, proxies and browser history (the notebook sends the header for the
 * dataset download too).
 */
import type { Context, MiddlewareHandler } from 'hono';
import type { HonoEnv } from '../../env';
import { admitContainerRun, type ContainerRunAdmission } from '../../application/auth/containerRunTokens';
import { TRAIN_JOB_TOKEN_TYPE, trainJobTokenAuthorizer } from '../../application/training/trainJobToken';
import { trainJobScopePorts } from '../../application/training/trainingServices';
import { TenantRole } from '../../domain/shared/types';
import { authMiddleware } from './authMiddleware';
import { parseOptionalBody, z } from '../routes/requestBody';

const authorize = trainJobTokenAuthorizer(trainJobScopePorts);

/** The run-token decision for one request carrying (or not) a train job token. */
export function admitTrainJobToken(c: Context<HonoEnv>): Promise<ContainerRunAdmission> {
  return admitContainerRun(c.env, {
    typ: TRAIN_JOB_TOKEN_TYPE,
    authorization: c.req.header('Authorization'),
    method: c.req.method.toUpperCase(),
    path: c.req.path.replace(/\/+$/, ''),
    readJson: () => parseOptionalBody(c, z.unknown()),
    authorize,
  });
}

/** Bind an admitted job token to the request: the job's tenant, a developer floor, no user. */
export function bindTrainJobRun(c: Context<HonoEnv>, admission: Extract<ContainerRunAdmission, { kind: 'admitted' }>): void {
  const { claims, db, segmentId } = admission;
  c.set('db', db);
  c.set('tenantId', claims.xt);
  c.set('role', TenantRole.DEVELOPER);
  c.set('containerRun', { typ: claims.typ, rid: claims.rid, tenantId: claims.xt });
  c.set('segmentId', segmentId);
}

export const TRAIN_JOB_TOKEN_FORBIDDEN = { error: 'This token is not valid for this endpoint', code: 'run_token_forbidden' } as const;

/**
 * `sessionFallback: true` (default) — the endpoint also serves people through `authMiddleware`;
 * `false` — it is the notebook's alone and a request without a job token is a 401.
 */
export function trainJobTokenOrSession(opts: { sessionFallback?: boolean } = {}): MiddlewareHandler<HonoEnv> {
  return async (c, next) => {
    const admission = await admitTrainJobToken(c);
    if (admission.kind === 'no_token') {
      if (opts.sessionFallback === false) return c.json({ error: 'A job token is required', code: 'run_token_required' }, 401);
      return authMiddleware(c, next);
    }
    if (admission.kind === 'forbidden') return c.json(TRAIN_JOB_TOKEN_FORBIDDEN, 403);
    bindTrainJobRun(c, admission);
    await next();
  };
}

/** The job a job-token request acts for, or null for a person's session. */
export function trainJobOf(c: Context<HonoEnv>): string | null {
  const run = c.get('containerRun');
  return run?.typ === TRAIN_JOB_TOKEN_TYPE ? run.rid : null;
}
