import { Hono, type Context } from 'hono';
import type { HonoEnv } from '../../env';
import { requestDb } from '../../application/shared/dbHandle';
import { listTenantMemberSecurity } from '../../application/admin/adminMemberSecurity';
import { loadMemberSecurityDetail } from '../../application/auth/sessionDirectory';
import {
  beginMfaSetup,
  confirmMfaEnable,
  disableMfa,
  regenerateRecoveryCodes,
} from '../../application/auth/mfaChallenge';
import { parseBody } from './requestBody';
import { MfaChallengeBody, MfaEnableBody } from './adminRoutes.schemas';
import { parseTenantId } from './adminRouteParams';
import { resolveTenantMember } from './adminRouteMember';
import { registerMemberCredentialRevocation } from './memberCredentialRevocationRoutes';
import { createAdminDirectoryRoutes } from './admin/directoryAdminRoutes';

/** The 400 for an MFA challenge body that carries neither a TOTP code nor a recovery code. */
const challengeCodeRequired = (
  c: Context<HonoEnv>,
  body: { code?: string; recoveryCode?: string },
): Response | null =>
  !body.code && !body.recoveryCode
    ? c.json({ error: 'A TOTP code or recovery code is required' }, 400)
    : null;

/**
 * Cross-tenant member security (list, detail, MFA, credential revocation) and the
 * user / tenant directories. Every route is gated by the parent's superadmin middleware.
 */
export function createAdminSecurityRoutes(): Hono<HonoEnv> {
  const router = new Hono<HonoEnv>();

  // GET /api/admin/security/users?tenantId=123
  router.get('/security/users', async (c) => {
    const tenantId = parseTenantId(c.req.query('tenantId'));
    if (!tenantId) return c.json({ error: 'tenantId is required' }, 400);
    return c.json({ users: await listTenantMemberSecurity(requestDb(c), tenantId) });
  });

  // GET /api/admin/security/users/:userId?tenantId=123
  router.get('/security/users/:userId', async (c) => {
    const target = await resolveTenantMember(c);
    if (target instanceof Response) return target;

    const detail = await loadMemberSecurityDetail(target.db, target.userId);
    if (!detail) return c.json({ error: 'User not found' }, 404);
    return c.json(detail);
  });

  // POST /api/admin/security/users/:userId/mfa/setup?tenantId=123
  router.post('/security/users/:userId/mfa/setup', async (c) => {
    const target = await resolveTenantMember(c);
    if (target instanceof Response) return target;

    const result = await beginMfaSetup(target.db, c.env, target.userId, 'Builderforce');
    if (!result.ok) return c.json({ error: result.error }, result.status);
    const { ok: _ok, ...setup } = result;
    return c.json(setup);
  });

  // POST /api/admin/security/users/:userId/mfa/enable?tenantId=123
  router.post('/security/users/:userId/mfa/enable', async (c) => {
    const { code } = await parseBody(c, MfaEnableBody);
    const target = await resolveTenantMember(c, () =>
      code ? null : c.json({ error: 'code is required' }, 400),
    );
    if (target instanceof Response) return target;
    // The precheck above already answered 400 for a missing code; this narrows it for the compiler.
    if (!code) return c.json({ error: 'code is required' }, 400);

    const result = await confirmMfaEnable(target.db, c.env, target.userId, code);
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json({ enabled: true, recoveryCodes: result.recoveryCodes });
  });

  // POST /api/admin/security/users/:userId/mfa/disable?tenantId=123
  router.post('/security/users/:userId/mfa/disable', async (c) => {
    const body = await parseBody(c, MfaChallengeBody);
    const target = await resolveTenantMember(c, () => challengeCodeRequired(c, body));
    if (target instanceof Response) return target;

    const result = await disableMfa(target.db, c.env, target.userId, body.code, body.recoveryCode);
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json(result.value);
  });

  // POST /api/admin/security/users/:userId/mfa/recovery-codes/regenerate?tenantId=123
  router.post('/security/users/:userId/mfa/recovery-codes/regenerate', async (c) => {
    const body = await parseBody(c, MfaChallengeBody);
    const target = await resolveTenantMember(c, () => challengeCodeRequired(c, body));
    if (target instanceof Response) return target;

    const result = await regenerateRecoveryCodes(target.db, c.env, target.userId, body.code, body.recoveryCode);
    if (!result.ok) return c.json({ error: result.error }, result.status);
    return c.json(result.value);
  });

  // POST /api/admin/security/users/:userId/{sessions/:sessionId/revoke,
  // sessions/revoke-all, tokens/:jti/revoke}?tenantId=123 — cross-tenant, behind
  // the superadmin gate. Same use case as the workspace security page's twin.
  registerMemberCredentialRevocation(router, '/security/users/:userId', {
    dbOf: requestDb,
    tenantOf: (c) => parseTenantId(c.req.query('tenantId')) ?? c.json({ error: 'tenantId is required' }, 400),
  });

  // GET /api/admin/users and /api/admin/tenants — the directories (search + paging).
  router.route('/', createAdminDirectoryRoutes());

  return router;
}
