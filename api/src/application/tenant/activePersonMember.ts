/**
 * THE predicate for "an active PERSON member of this workspace" — the one place the
 * membership rules `tenant match AND is_active AND seat_kind <> 'service'` are written.
 *
 * A `service` seat is a platform machine account (the QA agent, AUTH-G025): it is a real
 * `tenant_members` row so sessions work, but it is never a teammate, an assignee, a
 * recipient, a spend line or part of a member count. Every roster, picker, recommender,
 * recipient list and count asks this instead of re-spelling the seat-kind exemption.
 */
import { and, eq, ne, type SQL } from 'drizzle-orm';
import { SEAT_KIND } from '../../domain/tenant/SeatKind';
import { tenantMembers } from '../../infrastructure/database/schema';

/**
 * The drizzle condition over `tenant_members`; compose it with `and(...)` for further filters.
 * `tenantId` may be a SQL expression (e.g. a correlated `t.id` in a raw subquery) as well as a number.
 */
export function activePersonMember(tenantId: number | SQL): SQL {
  return and(
    eq(tenantMembers.tenantId, tenantId),
    eq(tenantMembers.isActive, true),
    ne(tenantMembers.seatKind, SEAT_KIND.SERVICE),
  ) as SQL;
}
