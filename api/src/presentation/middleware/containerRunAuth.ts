import type { MiddlewareHandler } from 'hono';
import type { HonoEnv } from '../../env';
import { admitContainerRun, type ContainerRunRequest } from '../../application/auth/containerRunTokens';
import type { TenantRole } from '../../domain/shared/types';
import { authMiddleware } from './authMiddleware';
import { parseOptionalBody, z } from '../routes/requestBody';

interface ContainerRunGateOptions {
  typ: string;
  role: TenantRole;
  authorize: (req: ContainerRunRequest) => Promise<boolean>;
  /**
   * What a request WITHOUT a valid run token does. `true` (default): it goes to
   * {@link authMiddleware}, so the router's other endpoints stay for people. `false`:
   * the router is the container's alone — it is refused (401), never offered a session.
   */
  sessionFallback?: boolean;
}

/**
 * Gate for a router whose container-facing endpoints are called by a managed container
 * with a run-scoped capability token (AUTH-G024).
 *
 *   - a request bearing a `typ` run token is admitted ONLY if `authorize` says the
 *     (method, path, body, run state) names the run the token is bound to — otherwise 403,
 *     so the token reaches nothing else on this router;
 *   - every other request goes to {@link authMiddleware}, unchanged (which also refuses a
 *     run token on any router that does not mount this gate: it carries no `tid`) — unless
 *     `sessionFallback: false`, where it is a 401 (see {@link containerRunOnly}).
 *
 * The admitted request is attributed to the token's tenant at `role` (the least the
 * container's endpoints need) and has no `userId`: it is a run, not a person. The run it
 * acts for is published as `containerRun`, so a handler can audit WHO acted (the run) and
 * tell the runner from a person.
 *
 * `authenticatedToken` is deliberately NOT set: that marker means "authMiddleware verified
 * this bearer as a session", and a run token is not one — a router stacked behind this gate
 * must still make its own session decision rather than inherit a pass.
 */
export function containerRunOrSession(opts: ContainerRunGateOptions): MiddlewareHandler<HonoEnv> {
  return async (c, next) => {
    const admission = await admitContainerRun(c.env, {
      typ: opts.typ,
      authorization: c.req.header('Authorization'),
      method: c.req.method.toUpperCase(),
      path: c.req.path.replace(/\/+$/, ''),
      // Tolerant read (an absent/malformed body is `{}`, which names no run): the
      // authorizer checks the one field it needs. Hono caches it for the handler's own read.
      readJson: () => parseOptionalBody(c, z.unknown()),
      authorize: opts.authorize,
    });
    if (admission.kind === 'no_token') {
      if (opts.sessionFallback === false) {
        return c.json({ error: 'A run token is required', code: 'run_token_required' }, 401);
      }
      return authMiddleware(c, next);
    }
    if (admission.kind === 'forbidden') {
      return c.json({ error: 'This token is not valid for this endpoint', code: 'run_token_forbidden' }, 403);
    }

    const { claims, db, segmentId } = admission;
    c.set('db', db);
    c.set('tenantId', claims.xt);
    c.set('role', opts.role);
    c.set('containerRun', { typ: claims.typ, rid: claims.rid, tenantId: claims.xt });
    c.set('segmentId', segmentId);
    await next();
  };
}

/** A router that belongs to a container alone: only its run token gets in, never a session. */
export function containerRunOnly(opts: Omit<ContainerRunGateOptions, 'sessionFallback'>): MiddlewareHandler<HonoEnv> {
  return containerRunOrSession({ ...opts, sessionFallback: false });
}
