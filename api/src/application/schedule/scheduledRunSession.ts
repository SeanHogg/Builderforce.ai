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
import { eq, gte, sql } from 'drizzle-orm';
import { resolveAppBaseUrl, type Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { adminAuditLog, authTokens, tenants, users } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { DAY_MS } from '../../domain/shared/time';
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

/** The record every scheduled run's session leaves, and what {@link isScheduledRunToken} recognises one by. */
const SESSION_ISSUED = 'SCHEDULED_RUN_SESSION_ISSUED';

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
  await writeAdminAudit(db, SESSION_ISSUED, null, {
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

/**
 * Whether the token a request was authenticated with belongs to a scheduled run's session, its first token or one renewed from
 * it. Read from what the server recorded when it issued the session, never from what the caller says. (The session's NAME is
 * rewritten when a token is renewed, so it cannot tell.)
 */
export async function isScheduledRunToken(db: Db, token: { tenantId: number; userId: string; jti: string }): Promise<boolean> {
  const [issued] = await db
    .select({ id: adminAuditLog.id })
    .from(adminAuditLog)
    .innerJoin(authTokens, sql`${authTokens.sessionId}::text = ${adminAuditLog.metadata}->>'authSessionId'`)
    .where(scopedToTenant(adminAuditLog, token.tenantId,
      eq(adminAuditLog.event, SESSION_ISSUED),
      eq(adminAuditLog.targetUserId, token.userId),
      // A run's session lasts minutes: older records cannot be this one's.
      gte(adminAuditLog.createdAt, new Date(Date.now() - DAY_MS)),
      eq(authTokens.jti, token.jti)))
    .limit(1);
  return issued !== undefined;
}

export async function revokeScheduledRunSession(db: Db, env: Env, session: Pick<ScheduledRunBrowserSession, 'user' | 'authSessionId'>): Promise<void> {
  await revokeSessionTokens(db, env, { userId: session.user.id, sessionId: session.authSessionId });
}
