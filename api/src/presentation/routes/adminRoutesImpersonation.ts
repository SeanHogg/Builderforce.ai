/**
 * Superadmin impersonation routes — /api/admin/impersonat*  (PRD §4.2).
 *
 * The parent applies superAdminMiddleware and mounts this at '/'. The static
 * `/impersonation/active` stays ahead of `/impersonation/:id`.
 */
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import { IMPERSONATION_TTL_SECONDS, startImpersonation } from '../../application/admin/impersonationStart';
import {
  endImpersonationSession,
  getActiveImpersonation,
  getImpersonationSession,
  listImpersonationSessions,
  switchImpersonationRole,
} from '../../application/admin/adminImpersonationSessions';
import { requestDb } from '../../application/shared/dbHandle';
import { limitParam, offsetParam } from '../../domain/shared/boundedInt';
import { legacyAliasNotice } from '../middleware/legacyAlias';
import { getClientIp, getUserAgent } from '../middleware/requestClaims';
import { adminActorId } from './adminRouteAudit';
import { parseBody } from './requestBody';
import { ImpersonationStartBody, SwitchRoleBody } from './adminRoutes.schemas';

export function createAdminImpersonationRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // POST /api/admin/impersonate   { userId, tenantId, reason? }   — DEPRECATED
  // Kept for already-written callers; successor is POST /api/admin/impersonation/start.
  // It used to sign a writable tenant JWT with no session and no audit row. It now
  // runs THE start use case, so it gets the same refusals, the read-only emulation
  // token and the audit trail. A caller that predates `reason` still works: the
  // session records that the legacy door was used, which is itself the audit fact.
  router.post('/impersonate', legacyAliasNotice('/api/admin/impersonation/start'), async (c) => {
    const body = await parseBody(c, ImpersonationStartBody);
    const result = await startImpersonation(c.env, requestDb(c), {
      adminId:   adminActorId(c),
      userId:    body.userId ?? '',
      tenantId:  body.tenantId ?? 0,
      role:      body.role,
      reason:    body.reason?.trim() || 'Legacy POST /api/admin/impersonate (no reason supplied)',
      ipAddress: getClientIp(c),
      userAgent: getUserAgent(c),
    });
    if (!result.ok) {
      return c.json({ error: result.error, ...(result.sessionId ? { sessionId: result.sessionId } : {}) }, result.status);
    }
    const s = result.started;
    // The legacy response shape, plus the session id so the caller can end it.
    return c.json({
      token:              s.token,
      expiresIn:          IMPERSONATION_TTL_SECONDS,
      userId:             s.user.id,
      email:              s.user.email,
      tenantId:           s.tenant.id,
      role:               s.role,
      emulationSessionId: s.sessionId,
    });
  });

  // POST /api/admin/impersonation/start — begin a session and return an emulation token.
  router.post('/impersonation/start', async (c) => {
    const body = await parseBody(c, ImpersonationStartBody);
    const result = await startImpersonation(c.env, requestDb(c), {
      adminId:        adminActorId(c),
      userId:         body.userId ?? '',
      tenantId:       body.tenantId ?? 0,
      role:           body.role,
      reason:         body.reason ?? '',
      enableDebugger: body.enableDebugger ?? false,
      ipAddress:      getClientIp(c),
      userAgent:      getUserAgent(c),
    });
    if (!result.ok) {
      return c.json({ error: result.error, ...(result.sessionId ? { sessionId: result.sessionId } : {}) }, result.status);
    }
    const { sessionId, ...started } = result.started;
    return c.json({ emulationSessionId: sessionId, ...started });
  });

  // POST /api/admin/impersonation/:id/end — end an active session and invalidate its token.
  router.post('/impersonation/:id/end', async (c) => {
    const result = await endImpersonationSession(c.env, requestDb(c), adminActorId(c), c.req.param('id'));
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json({ ok: true, sessionId: result.sessionId, durationMinutes: result.durationMinutes });
  });

  // POST /api/admin/impersonation/:id/switch-role — switch the role mid-session, re-issue the token.
  router.post('/impersonation/:id/switch-role', async (c) => {
    const { role: requestedRole } = await parseBody(c, SwitchRoleBody);
    if (!requestedRole) return c.json({ error: 'role is required' }, 400);

    const result = await switchImpersonationRole(c.env, requestDb(c), adminActorId(c), c.req.param('id'), requestedRole);
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json({ ok: true, token: result.token, role: result.role });
  });

  // GET /api/admin/impersonation/active — the requesting admin's currently active session (if any).
  router.get('/impersonation/active', async (c) => {
    return c.json({ session: await getActiveImpersonation(requestDb(c), adminActorId(c)) });
  });

  // GET /api/admin/impersonation — all impersonation sessions (paginated).
  router.get('/impersonation', async (c) => {
    const limit  = limitParam(c.req.query('limit'), 50, 200);
    const offset = offsetParam(c.req.query('offset'));
    return c.json({ sessions: await listImpersonationSessions(requestDb(c), limit, offset) });
  });

  // GET /api/admin/impersonation/:id — one session including its role-switch history.
  router.get('/impersonation/:id', async (c) => {
    const detail = await getImpersonationSession(requestDb(c), c.req.param('id'));
    if (!detail) return c.json({ error: 'Session not found' }, 404);
    return c.json(detail);
  });

  return router;
}
