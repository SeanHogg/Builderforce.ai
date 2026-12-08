/**
 * The superadmin `/security/users?tenantId=` list: a tenant's active members with
 * their MFA state and live session / token counts.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { tenantMembers, users } from '../../infrastructure/database/schema';
import { countActiveSessionsAndTokens } from '../security/sessionCounts';

export async function listTenantMemberSecurity(db: Db, tenantId: number) {
  const memberRows = await db
    .select({
      userId: users.id,
      email: users.email,
      username: users.username,
      displayName: users.displayName,
      mfaEnabled: users.mfaEnabled,
      mfaEnabledAt: users.mfaEnabledAt,
    })
    .from(tenantMembers)
    .innerJoin(users, eq(users.id, tenantMembers.userId))
    .where(and(eq(tenantMembers.tenantId, tenantId), eq(tenantMembers.isActive, true)));

  const { sessionsByUser, tokensByUser } = await countActiveSessionsAndTokens(db, memberRows.map((row) => row.userId));

  return memberRows.map((row) => ({
    id: row.userId,
    email: row.email,
    username: row.username,
    displayName: row.displayName,
    mfaEnabled: row.mfaEnabled,
    mfaEnabledAt: row.mfaEnabledAt,
    activeSessions: sessionsByUser.get(row.userId) ?? 0,
    activeTokens: tokensByUser.get(row.userId) ?? 0,
  }));
}
