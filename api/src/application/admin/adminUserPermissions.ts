/**
 * Superadmin per-user permission use cases: write a member's permission overrides
 * and read the resolved breakdown the Permission Debugger shows.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { tenantMembers, userPermissionOverrides } from '../../infrastructure/database/schema';
import { excluded } from '../../infrastructure/database/upsert';
import { invalidateMemberPermissions, permissionBreakdownFor, type PermissionBreakdown } from '../rbac/effectivePermissions';

export interface UserPermissionOverrideInput {
  permission: string;
  granted: boolean;
  /** ISO timestamp; absent or empty = never expires. */
  expiresAt?: string | null;
}

/** ONE multi-row upsert of a member's per-user overrides, then drop their cached permission set. */
export async function saveUserPermissionOverrides(
  db: Db,
  env: Env,
  input: { tenantId: number; userId: string; overrides: readonly UserPermissionOverrideInput[]; actorId: string },
): Promise<void> {
  const { tenantId, userId, overrides, actorId } = input;
  if (overrides.length) {
    await db
      .insert(userPermissionOverrides)
      .values(overrides.map((o) => ({
        tenantId,
        userId,
        permission: o.permission,
        granted: o.granted,
        expiresAt: o.expiresAt ? new Date(o.expiresAt) : null,
        createdBy: actorId,
      })))
      .onConflictDoUpdate({
        target: [userPermissionOverrides.tenantId, userPermissionOverrides.userId, userPermissionOverrides.permission],
        set: { granted: excluded(userPermissionOverrides.granted), expiresAt: excluded(userPermissionOverrides.expiresAt) },
      });
  }
  await invalidateMemberPermissions(env, tenantId, userId);
}

/**
 * A user's resolved permissions in one tenant — role, every layer and the fold —
 * or `null` when they hold no membership there (active or not: the debugger also
 * explains a suspended seat).
 */
export async function loadUserEffectivePermissions(
  db: Db,
  tenantId: number,
  userId: string,
): Promise<(PermissionBreakdown & { role: string }) | null> {
  const [membership] = await db
    .select({ role: tenantMembers.role })
    .from(tenantMembers)
    .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.userId, userId)))
    .limit(1);
  if (!membership) return null;
  return { role: membership.role, ...(await permissionBreakdownFor(db, tenantId, userId, membership.role)) };
}
