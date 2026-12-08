/**
 * Impersonation session lifecycle AFTER start (PRD §4.2): end, switch role, and the
 * three reads the admin console shows (active / list / detail). Starting lives in
 * impersonationStart.ts; the cached session verdict in emulationSessions.ts.
 */
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import {
  adminImpersonationRoleSwitches,
  adminImpersonationSessions,
  tenants,
  users,
} from '../../infrastructure/database/schema';
import { decodeJwtPayload, signEmulationJwt } from '../../infrastructure/auth/JwtService';
import { writeAdminAudit } from '../../infrastructure/audit/adminAudit';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { revokeSessionTokens } from '../auth/sessionRevocation';
import { resolveImpersonationRole } from './impersonationRole';
import { invalidateEmulationSession } from './emulationSessions';

/** The session's timestamps as ISO strings (null when unset), the shape every JSON response uses. */
export function sessionDatesIso(s: { startedAt: Date | null; endedAt: Date | null; expiresAt: Date | null }) {
  return {
    startedAt: s.startedAt?.toISOString() ?? null,
    endedAt:   s.endedAt?.toISOString() ?? null,
    expiresAt: s.expiresAt?.toISOString() ?? null,
  };
}

/**
 * Kill a session's current emulation token: drop the cached session verdict the
 * emulation middleware keeps, then revoke the JTI so the token dies now.
 */
export async function retireSessionToken(env: Env, db: Db, sessionId: string, tokenJti: string | null): Promise<void> {
  await invalidateEmulationSession(env, sessionId);
  if (tokenJti) await revokeSessionTokens(db, env, { jti: tokenJti });
}

export type EndSessionResult =
  | { ok: true; sessionId: string; durationMinutes: number }
  | { ok: false; status: 404 | 409; error: string };

/** End the admin's own session and invalidate its token. */
export async function endImpersonationSession(
  env: Env,
  db: Db,
  adminId: string,
  sessionId: string,
): Promise<EndSessionResult> {
  const [session] = await db
    .select()
    .from(adminImpersonationSessions)
    .where(acrossTenants(adminImpersonationSessions, 'platform_admin', eq(adminImpersonationSessions.id, sessionId), eq(adminImpersonationSessions.adminUserId, adminId)))
    .limit(1);

  if (!session) return { ok: false, status: 404, error: 'Session not found' };
  if (session.endedAt) return { ok: false, status: 409, error: 'Session already ended' };

  const now = new Date();
  await db
    .update(adminImpersonationSessions)
    .set({ endedAt: now, endReason: 'MANUAL' })
    .where(acrossTenants(adminImpersonationSessions, 'platform_admin', eq(adminImpersonationSessions.id, sessionId)));
  await retireSessionToken(env, db, sessionId, session.tokenJti);

  const durationMs = now.getTime() - (session.startedAt?.getTime() ?? now.getTime());
  const durationMinutes = Math.round(durationMs / 60_000);

  await writeAdminAudit(db, 'IMPERSONATION_ENDED', adminId, {
    targetUserId: session.targetUserId,
    tenantId:     session.tenantId,
    metadata:     { sessionId, endReason: 'MANUAL', durationMinutes, writeBlockCount: session.writeBlockCount },
  });

  return { ok: true, sessionId, durationMinutes };
}

export type SwitchRoleResult =
  | { ok: true; token: string; role: string }
  | { ok: false; status: 400 | 403 | 404; error: string };

/** Switch the role mid-session and re-issue the token. */
export async function switchImpersonationRole(
  env: Env,
  db: Db,
  adminId: string,
  sessionId: string,
  requestedRole: string,
): Promise<SwitchRoleResult> {
  const [session] = await db
    .select()
    .from(adminImpersonationSessions)
    .where(acrossTenants(
      adminImpersonationSessions,
      'platform_admin',
      eq(adminImpersonationSessions.id, sessionId),
      eq(adminImpersonationSessions.adminUserId, adminId),
      isNull(adminImpersonationSessions.endedAt),
    ))
    .limit(1);
  if (!session) return { ok: false, status: 404, error: 'Active session not found' };

  const roleDecision = await resolveImpersonationRole(db, session.tenantId, session.targetUserId, requestedRole);
  if (!roleDecision.ok) return { ok: false, status: roleDecision.status, error: roleDecision.error };
  const role = roleDecision.role;
  const fromRole = session.roleOverride;

  await db.insert(adminImpersonationRoleSwitches).values({ sessionId, fromRole, toRole: role });

  const newToken = await signEmulationJwt(
    {
      sub:    session.targetUserId,
      tid:    session.tenantId,
      role:   role as Parameters<typeof signEmulationJwt>[0]['role'],
      emuBy:  adminId,
      emuSid: sessionId,
    },
    env.JWT_SECRET,
  );

  // Update the session's current role AND its live JTI — the emulation middleware
  // rejects any token whose jti differs from the stored one, so without this the
  // freshly issued token was refused as "superseded" and the old one kept working.
  const newJti = decodeJwtPayload<{ jti?: string }>(newToken).jti;
  await db
    .update(adminImpersonationSessions)
    .set({ roleOverride: role, ...(newJti ? { tokenJti: newJti } : {}) })
    .where(acrossTenants(adminImpersonationSessions, 'platform_admin', eq(adminImpersonationSessions.id, sessionId)));
  // Drops the cached JTI so the switch bites now, and revokes the old token.
  await retireSessionToken(env, db, sessionId, session.tokenJti);

  await writeAdminAudit(db, 'IMPERSONATION_PERSONA_SWITCHED', adminId, {
    targetUserId: session.targetUserId,
    tenantId:     session.tenantId,
    metadata:     { sessionId, fromRole, toRole: role },
  });

  return { ok: true, token: newToken, role };
}

/** The admin's currently active session with its target user and tenant, or null. */
export async function getActiveImpersonation(db: Db, adminId: string) {
  const [session] = await db
    .select()
    .from(adminImpersonationSessions)
    .where(acrossTenants(
      adminImpersonationSessions,
      'platform_admin',
      eq(adminImpersonationSessions.adminUserId, adminId),
      isNull(adminImpersonationSessions.endedAt),
      gt(adminImpersonationSessions.expiresAt, new Date()),
    ))
    .limit(1);
  if (!session) return null;

  const [targetUser] = await db
    .select({ id: users.id, email: users.email, displayName: users.displayName, avatarUrl: users.avatarUrl })
    .from(users)
    .where(eq(users.id, session.targetUserId))
    .limit(1);

  const [tenant] = await db
    .select({ id: tenants.id, name: tenants.name, slug: tenants.slug })
    .from(tenants)
    .where(eq(tenants.id, session.tenantId))
    .limit(1);

  return {
    id:              session.id,
    role:            session.roleOverride,
    startedAt:       session.startedAt?.toISOString(),
    expiresAt:       session.expiresAt?.toISOString(),
    debuggerEnabled: session.debuggerEnabled,
    user:            targetUser ?? null,
    tenant:          tenant ?? null,
  };
}

/** All impersonation sessions, newest first (paginated), with ISO timestamps. */
export async function listImpersonationSessions(db: Db, limit: number, offset: number) {
  const rows = await db
    .select({
      id:              adminImpersonationSessions.id,
      adminUserId:     adminImpersonationSessions.adminUserId,
      targetUserId:    adminImpersonationSessions.targetUserId,
      tenantId:        adminImpersonationSessions.tenantId,
      roleOverride:    adminImpersonationSessions.roleOverride,
      reason:          adminImpersonationSessions.reason,
      startedAt:       adminImpersonationSessions.startedAt,
      endedAt:         adminImpersonationSessions.endedAt,
      expiresAt:       adminImpersonationSessions.expiresAt,
      endReason:       adminImpersonationSessions.endReason,
      writeBlockCount: adminImpersonationSessions.writeBlockCount,
      debuggerEnabled: adminImpersonationSessions.debuggerEnabled,
      ipAddress:       adminImpersonationSessions.ipAddress,
      adminEmail:      users.email,
    })
    .from(adminImpersonationSessions)
    .leftJoin(users, eq(users.id, adminImpersonationSessions.adminUserId))
    .orderBy(desc(adminImpersonationSessions.startedAt))
    .limit(limit)
    .offset(offset);
  return rows.map((r) => ({ ...r, ...sessionDatesIso(r) }));
}

/** One session with its target user and role-switch history, or null. */
export async function getImpersonationSession(db: Db, sessionId: string) {
  const [session] = await db
    .select()
    .from(adminImpersonationSessions)
    .where(acrossTenants(adminImpersonationSessions, 'platform_admin', eq(adminImpersonationSessions.id, sessionId)))
    .limit(1);
  if (!session) return null;

  const roleSwitches = await db
    .select()
    .from(adminImpersonationRoleSwitches)
    .where(eq(adminImpersonationRoleSwitches.sessionId, sessionId))
    .orderBy(adminImpersonationRoleSwitches.switchedAt).limit(LIST_ROW_CAP);

  const [targetUser] = await db
    .select({ id: users.id, email: users.email, displayName: users.displayName })
    .from(users)
    .where(eq(users.id, session.targetUserId))
    .limit(1);

  return {
    session: { ...session, ...sessionDatesIso(session), targetUser: targetUser ?? null },
    roleSwitches: roleSwitches.map((r) => ({ ...r, switchedAt: r.switchedAt?.toISOString() ?? null })),
  };
}
