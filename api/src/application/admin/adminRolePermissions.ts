/**
 * Superadmin role-permission matrix edit: ONE multi-row upsert of a role's overrides.
 * The route audits, drops the cached role set ({@link invalidateRolePermissions}) and
 * re-reads the result through `permissionsForRole`.
 */
import type { Db } from '../../infrastructure/database/connection';
import { rolePermissionOverrides } from '../../infrastructure/database/schema';
import { excluded } from '../../infrastructure/database/upsert';

export interface RolePermissionOverrideInput {
  permission: string;
  granted: boolean;
  reason?: string | null;
}

export async function upsertRolePermissionOverrides(
  db: Db,
  input: { role: string; overrides: readonly RolePermissionOverrideInput[]; actorId: string },
): Promise<void> {
  const { role, overrides, actorId } = input;
  if (!overrides.length) return;
  await db
    .insert(rolePermissionOverrides)
    .values(overrides.map((o) => ({
      role,
      permission: o.permission,
      granted: o.granted,
      reason: o.reason ?? null,
      createdBy: actorId,
    })))
    .onConflictDoUpdate({
      target: [rolePermissionOverrides.role, rolePermissionOverrides.permission],
      set: { granted: excluded(rolePermissionOverrides.granted), reason: excluded(rolePermissionOverrides.reason) },
    });
}
