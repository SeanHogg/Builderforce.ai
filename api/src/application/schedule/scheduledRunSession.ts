/**
 * The browser session a scheduled run loads its board with.
 *
 * A scheduled run acts as the member who saved the schedule (`creation_sessions.schedule_set_by`)
 * — on their tenant role and their board grant, nothing wider. It gets a REAL, revocable session
 * minted through the ordinary primitives (ledgered, expiring), named for the run, capped at the
 * run's ceiling, and revoked when the run ends. Same shape as the QA self-test session
 * (`qa/issueQaSelfTestSession.ts`), so the headless container writes it into the app's storage
 * the same way (`api/session-container/server.mjs`).
 */
import { eq } from 'drizzle-orm';
import { resolveAppBaseUrl, type Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { tenants, users } from '../../infrastructure/database/schema';
import { decodeJwtPayload } from '../../infrastructure/auth/JwtService';
import { mintWebSessionToken } from '../../infrastructure/auth/webSessionToken';
import { mintTenantSessionToken } from '../../infrastructure/auth/tenantSessionToken';
import { writeAdminAudit } from '../../infrastructure/audit/adminAudit';
import { revokeSessionTokens } from '../auth/sessionRevocation';
import { tenantRoleOf } from '../tenant/tenantRoles';

export interface ScheduledRunBrowserSession {
  webToken: string;
  tenantToken: string;
  user: { id: string; email: string };
  tenant: { id: number; name: string };
  appBaseUrl: string;
  ttlSeconds: number;
  /** The auth session id — revoked when the run ends. Never sent to the container. */
  authSessionId: string;
}

export class ScheduledRunOwnerError extends Error {}

export async function issueScheduledRunSession(
  db: Db,
  env: Env,
  input: { tenantId: number; userId: string; runId: string; sessionId: string; ttlSeconds: number },
): Promise<ScheduledRunBrowserSession> {
  const role = await tenantRoleOf(db, input.tenantId, input.userId);
  const [user] = await db.select({ id: users.id, email: users.email }).from(users).where(eq(users.id, input.userId)).limit(1);
  if (!role || !user) throw new ScheduledRunOwnerError('the member who scheduled this session is no longer in the workspace');

  const web = await mintWebSessionToken(db, env.JWT_SECRET, {
    userId: user.id,
    email: user.email,
    username: user.id,
    sessionName: `Scheduled run ${input.runId}`,
    expiresIn: input.ttlSeconds,
  });
  const authSessionId = decodeJwtPayload<{ sid?: string }>(web.token).sid;
  if (!authSessionId) throw new Error('scheduled run web session carried no session id');
  const tenantSession = await mintTenantSessionToken(db, env.JWT_SECRET, {
    userId: user.id,
    tenantId: input.tenantId,
    // No `role`: the mint resolves the member's REAL tenant role from their membership.
    expiresIn: input.ttlSeconds,
    sessionId: authSessionId,
  });
  await writeAdminAudit(db, 'SCHEDULED_RUN_SESSION_ISSUED', null, {
    tenantId: input.tenantId,
    targetUserId: user.id,
    metadata: { runId: input.runId, sessionId: input.sessionId, authSessionId },
  });
  const [tenant] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, input.tenantId)).limit(1);
  return {
    webToken: web.token,
    tenantToken: tenantSession.token,
    user: { id: user.id, email: user.email },
    tenant: { id: input.tenantId, name: tenant?.name ?? '' },
    appBaseUrl: resolveAppBaseUrl(env),
    ttlSeconds: input.ttlSeconds,
    authSessionId,
  };
}

export async function revokeScheduledRunSession(db: Db, env: Env, session: Pick<ScheduledRunBrowserSession, 'user' | 'authSessionId'>): Promise<void> {
  await revokeSessionTokens(db, env, { userId: session.user.id, sessionId: session.authSessionId });
}
