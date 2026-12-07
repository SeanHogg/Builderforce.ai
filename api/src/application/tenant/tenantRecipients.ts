/**
 * Who in a workspace hears about it — the ONE query for "active members holding one
 * of these roles". Notification fan-outs (approvals, alerts, incidents, spend caps,
 * investor inquiries, credential alerts) all resolve their audience here, so the
 * active-membership predicate is written once.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { TenantRoleName } from '../../domain/shared/types';
import { tenantMembers, users } from '../../infrastructure/database/schema';

/** The audience for operational notifications: the people who run the workspace. */
export const MANAGER_NOTIFICATION_ROLES = ['owner', 'manager'] as const;

interface TenantRecipient {
  userId: string;
  email: string;
  displayName: string | null;
}

/** Active members of a tenant holding any of `roles`, with their email addresses. */
export async function listTenantRecipients(
  db: Db,
  tenantId: number,
  roles: readonly TenantRoleName[] = MANAGER_NOTIFICATION_ROLES,
  limit?: number,
): Promise<TenantRecipient[]> {
  const query = db
    .select({ userId: users.id, email: users.email, displayName: users.displayName })
    .from(tenantMembers)
    .innerJoin(users, eq(tenantMembers.userId, users.id))
    .where(and(
      eq(tenantMembers.tenantId, tenantId),
      eq(tenantMembers.isActive, true),
      inArray(tenantMembers.role, [...roles]),
    ));
  return limit === undefined ? query : query.limit(limit);
}
