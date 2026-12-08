import type { TenantMemberProps } from './tenantProps';

/**
 * Put a membership into a roster: REACTIVATE the row this person already has,
 * or append one when they have none. Pure — returns a new roster.
 *
 * `removeMember` deactivates in place — `is_active` is how this platform suspends
 * a membership without losing its history or its per-seat spend bookkeeping — so
 * a removed person still holds an entry here while `Tenant.getMember`, which only
 * sees active rows, correctly reports none. Appending unconditionally therefore
 * produced a roster carrying TWO entries for one `(tenant_id, user_id)`, and the
 * repository persists the roster with a single `INSERT … ON CONFLICT DO UPDATE`,
 * which Postgres refuses outright when two values target the same conflicting row.
 * The whole write failed, so nobody who had ever been removed could be added back —
 * including a canvas guest returning to a board, where the failure was swallowed by
 * the invitation-accept loop and surfaced to the invitee as an unseatable invite.
 *
 * `joinedAt` is deliberately preserved: the repository's upsert does not write it,
 * so re-stamping it here would leave the aggregate disagreeing with the stored row.
 */
export function rosterWith(members: readonly TenantMemberProps[], member: TenantMemberProps): TenantMemberProps[] {
  if (!members.some(m => m.userId === member.userId)) {
    return [...members, member];
  }
  return members.map(m => m.userId === member.userId
    ? { ...m, role: member.role, isActive: true, seatKind: member.seatKind }
    : m);
}
