/**
 * A tenant's active members with their MFA state and live session / token counts.
 * Serves BOTH the superadmin `/security/users?tenantId=` list and the tenant-scoped
 * `/tenants/:id/security/users` workforce list: the query is identical, the tenant
 * view just asks for the membership and personality columns as well.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { tenantMembers, users } from '../../infrastructure/database/schema';
import { countActiveSessionsAndTokens } from '../security/sessionCounts';

export interface ListMemberSecurityOptions {
  /** Add `psychometric` (parsed), `role` and `joinedAt` — the columns a workforce card shows — to each row. Default false. */
  includeMembership?: boolean;
}

export async function listTenantMemberSecurity(db: Db, tenantId: number, opts: ListMemberSecurityOptions = {}) {
  const memberRows = await db
    .select({
      userId: users.id,
      email: users.email,
      username: users.username,
      displayName: users.displayName,
      mfaEnabled: users.mfaEnabled,
      mfaEnabledAt: users.mfaEnabledAt,
      psychometric: users.psychometric,
      role: tenantMembers.role,
      joinedAt: tenantMembers.joinedAt,
    })
    .from(tenantMembers)
    .innerJoin(users, eq(users.id, tenantMembers.userId))
    .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.isActive, true)));

  const { sessionsByUser, tokensByUser } = await countActiveSessionsAndTokens(db, memberRows.map((row) => row.userId));

  return memberRows.map((row) => {
    const base = {
      id: row.userId,
      email: row.email,
      username: row.username,
      displayName: row.displayName,
      mfaEnabled: row.mfaEnabled,
      mfaEnabledAt: row.mfaEnabledAt,
    };
    const counts = {
      activeSessions: sessionsByUser.get(row.userId) ?? 0,
      activeTokens: tokensByUser.get(row.userId) ?? 0,
    };
    if (!opts.includeMembership) return { ...base, ...counts };
    return {
      ...base,
      // A person's personality (parsed) — displayed on their card, self-hides when unset.
      psychometric: row.psychometric ? (JSON.parse(row.psychometric) as unknown) : null,
      role: row.role,
      joinedAt: row.joinedAt,
      ...counts,
    };
  });
}
