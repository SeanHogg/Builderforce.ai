/**
 * Per-user superadmin actions and read views — force-logout, forced password reset,
 * suspend/activate, the plan usage-limit exemption, a tenant's member list, a user's workspaces and the impersonation
 * sessions that targeted them. The admin users routes parse, authorise and audit;
 * every query and infrastructure call lives here.
 */
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { resolveAppBaseUrl, type Env } from '../../env';
import {
  adminImpersonationSessions,
  magicLinkTokens,
  tenantMembers,
  tenants,
  users,
} from '../../infrastructure/database/schema';
import { sendAdminPasswordResetEmail } from '../../infrastructure/email/EmailService';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { randomHex } from '../../domain/shared/bytes';
import { invalidateSessionVersion, revokeSessionTokens } from '../auth/sessionRevocation';
import { sendTransactionalEmail } from '../email/sendEmail';
import { invalidateCached } from '../../infrastructure/cache/readThroughCache';
import { invalidateJwtMembershipCache } from '../../infrastructure/auth/keyResolutionCache';
import { invalidateUsageLimitsExemptFlag } from '../../infrastructure/auth/usageLimitsExemptFlag';
import {
  adminIssuerCacheKey,
  invalidateSuperadminFlag,
  revokeSuperadminStanding,
} from '../../infrastructure/auth/superadminFlag';
import { isUsageLimitsExempt, type UsageLimitsExemptSetting } from '../../domain/tenant/usageLimitsExempt';
import { invalidateOnlineAgentHost } from '../llm/egressHosts';
import { tenantLimitsExemptMemberCacheKey } from '../llm/tenantTokenAvailability';

const PASSWORD_RESET_TTL_MS = 24 * 60 * 60 * 1000;

/** One tenant's members (newest first, capped at 200) for the admin member list. */
export async function listTenantMembersForAdmin(db: Db, tenantId: number): Promise<unknown[]> {
  const rows = await db.execute(sql`
    SELECT
      u.id,
      u.email,
      u.username,
      u.display_name AS "displayName",
      tm.role,
      tm.is_active AS "isActive",
      tm.joined_at AS "joinedAt"
    FROM tenant_members tm
    JOIN users u ON u.id = tm.user_id
    WHERE tm.tenant_id = ${tenantId}
    ORDER BY tm.joined_at DESC
    LIMIT 200
  `);
  return rows.rows;
}

/** Bump session_version (JWT-level invalidation) and revoke every active token and session. */
export async function forceLogoutUser(db: Db, env: Env, userId: string): Promise<void> {
  await db.update(users).set({ sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, userId));
  // authMiddleware reads the counter through the cache — drop it with the increment.
  await invalidateSessionVersion(env, userId);
  // Revoke every active token and session — and the worker's cached verdicts.
  await revokeSessionTokens(db, env, { userId });
}

/**
 * Mint a 24-hour magic link for a user (retiring their unused ones) and start the
 * reset mail. `delivery` is the in-flight send for the caller to run in the
 * background; `null` when the user does not exist.
 */
export async function startAdminPasswordReset(
  db: Db,
  env: Env,
  userId: string,
): Promise<{ email: string; delivery: Promise<unknown> } | null> {
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user) return null;

  const token = randomHex(32);
  await db
    .update(magicLinkTokens)
    .set({ used: true })
    .where(and(eq(magicLinkTokens.email, user.email), eq(magicLinkTokens.used, false)));
  await db.insert(magicLinkTokens).values({
    email: user.email,
    token,
    expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
    redirect: '/settings/account',
  });

  const magicUrl = `${resolveAppBaseUrl(env)}/auth/magic-link?token=${encodeURIComponent(token)}`;
  // The admin triggering this may not share the target's language, so the
  // resolver's stored-locale lookup (keyed on the TARGET's address) is what
  // matters here; the admin's request headers are only a last resort.
  const delivery = sendTransactionalEmail(
    env,
    db,
    user.email,
    ({ locale }) => sendAdminPasswordResetEmail(env, user.email, magicUrl, locale),
    { deliveryType: 'admin:password-reset', onDeliveryFailure: 'return' },
  );
  return { email: user.email, delivery };
}

/** The workspaces a user holds a member row in (active or not) — each has a cached membership entry. */
async function memberTenantIds(db: Db, userId: string): Promise<number[]> {
  const rows = await db
    .select({ tenantId: tenantMembers.tenantId })
    .from(tenantMembers)
    .where(eq(tenantMembers.userId, userId));
  return rows.map((r) => r.tenantId);
}

/**
 * Suspend or re-activate a user; a suspension also kicks every live session and token. A suspended
 * user has no membership (`resolveTenantMembership`), is no superadmin (`resolveIsSuperadmin`) and
 * vouches for no admin-console key (`resolveAdminIssuer`), so every one of those cached verdicts is
 * dropped here and the change bites on the next request — the keys the user minted stop with them.
 *
 * Sessions are revoked FIRST, so a cache drop that fails can never leave the user signed in; every
 * drop is then attempted (one failure does not skip the rest) and the first failure is rethrown, so
 * the admin learns the suspension did not fully bite.
 */
export async function setUserSuspended(db: Db, env: Env, userId: string, suspended: boolean): Promise<void> {
  await db
    .update(users)
    .set({ isSuspended: suspended, updatedAt: sql`now()` })
    .where(eq(users.id, userId));
  // Suspended users are kicked immediately — including at the legacy worker,
  // whose cached verdict the use case drops.
  if (suspended) await revokeSessionTokens(db, env, { userId });
  // Suspending tightens access: invalidate strictly. Re-activating only loosens.
  const change = suspended ? 'revoke' : 'grant';
  const tenantIds = await memberTenantIds(db, userId);
  const drops = await Promise.allSettled([
    suspended ? revokeSuperadminStanding(env, userId) : invalidateSuperadminFlag(env, userId),
    ...tenantIds.map((tenantId) => invalidateJwtMembershipCache(env, tenantId, userId, change)),
    // A suspended manager's agent host stops carrying the workspace's provider calls.
    ...tenantIds.map((tenantId) => invalidateOnlineAgentHost(env, tenantId)),
  ]);
  const failed = drops.find((drop): drop is PromiseRejectedResult => drop.status === 'rejected');
  if (failed) throw failed.reason;
}

/** A user's plan usage-limit standing: the stored override and the effective verdict. */
export interface UserUsageLimitsState {
  usageLimitsExempt: UsageLimitsExemptSetting;
  limitsExempt: boolean;
}

/**
 * Set (true/false) or clear (null) a user's plan usage-limit exemption
 * (`domain/tenant/usageLimitsExempt`), then drop every cache that holds the old verdict
 * so it bites on the next request: the user's cached flag, their membership entry in each
 * workspace (the gateway reads `limitsExempt` from it) and each workspace's
 * "has an exempt member" verdict. The consumption snapshot needs nothing: its bucket is
 * chosen per request from the fresh verdict. Null when the user does not exist.
 */
export async function setUserUsageLimitsExempt(
  db: Db,
  env: Env,
  userId: string,
  exempt: UsageLimitsExemptSetting,
): Promise<UserUsageLimitsState | null> {
  const [row] = await db
    .update(users)
    .set({ usageLimitsExempt: exempt, updatedAt: sql`now()` })
    .where(eq(users.id, userId))
    .returning({ isSuperadmin: users.isSuperadmin });
  if (!row) return null;
  const limitsExempt = isUsageLimitsExempt({ isSuperadmin: row.isSuperadmin, usageLimitsExempt: exempt });

  const tenantIds = await memberTenantIds(db, userId);
  // Losing the exemption tightens access: invalidate strictly. Gaining it only loosens.
  const change = limitsExempt ? 'grant' : 'revoke';
  await Promise.all([
    invalidateUsageLimitsExemptFlag(env, userId),
    // The admin-issuer verdict carries this user's `limitsExempt` for their admin-console keys.
    invalidateCached(env, adminIssuerCacheKey(userId)),
    ...tenantIds.flatMap((tenantId) => [
      invalidateJwtMembershipCache(env, tenantId, userId, change),
      invalidateCached(env, tenantLimitsExemptMemberCacheKey(tenantId)),
    ]),
  ]);
  return { usageLimitsExempt: exempt, limitsExempt };
}

/** A user's active workspace memberships (tenantId, name, slug, role, joinedAt as ISO). */
export async function listUserWorkspaces(db: Db, userId: string) {
  const rows = await db
    .select({
      tenantId: tenantMembers.tenantId,
      name: tenants.name,
      slug: tenants.slug,
      role: tenantMembers.role,
      joinedAt: tenantMembers.joinedAt,
    })
    .from(tenantMembers)
    .innerJoin(tenants, eq(tenants.id, tenantMembers.tenantId))
    .where(and(eq(tenantMembers.userId, userId), eq(tenantMembers.isActive, true)))
    .orderBy(tenantMembers.joinedAt).limit(LIST_ROW_CAP);
  return rows.map((r) => ({
    tenantId: r.tenantId,
    name: r.name,
    slug: r.slug,
    role: r.role,
    joinedAt: r.joinedAt instanceof Date ? r.joinedAt.toISOString() : (r.joinedAt ?? null),
  }));
}

/** The latest 50 impersonation sessions that targeted a user, for target transparency. */
export async function listAdminAccessSessions(db: Db, userId: string) {
  const rows = await db
    .select({
      id: adminImpersonationSessions.id,
      adminUserId: adminImpersonationSessions.adminUserId,
      tenantId: adminImpersonationSessions.tenantId,
      roleOverride: adminImpersonationSessions.roleOverride,
      startedAt: adminImpersonationSessions.startedAt,
      endedAt: adminImpersonationSessions.endedAt,
      expiresAt: adminImpersonationSessions.expiresAt,
      endReason: adminImpersonationSessions.endReason,
    })
    .from(adminImpersonationSessions)
    .where(eq(adminImpersonationSessions.targetUserId, userId))
    .orderBy(desc(adminImpersonationSessions.startedAt))
    .limit(50);
  return rows.map((r) => ({
    ...r,
    startedAt: r.startedAt?.toISOString() ?? null,
    endedAt: r.endedAt?.toISOString() ?? null,
    expiresAt: r.expiresAt?.toISOString() ?? null,
    durationSeconds: r.endedAt && r.startedAt ? Math.floor((r.endedAt.getTime() - r.startedAt.getTime()) / 1000) : null,
    // adminUserId is exposed here for superadmin use; the end-user transparency API filters it out
  }));
}
