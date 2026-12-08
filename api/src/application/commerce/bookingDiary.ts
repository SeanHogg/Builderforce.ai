/** Read-side views over reservations: the diary, the busy intervals, and the outcome counts. */

import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { bookingReservations } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';

/** The diary — upcoming reservations, optionally for one host. */
export async function upcoming(db: Db, tenantId: number, hostRef?: string) {
  return db
    .select()
    .from(bookingReservations)
    .where(scopedToTenant(bookingReservations, tenantId, and(
      ne(bookingReservations.status, 'cancelled'),
      sql`${bookingReservations.endsAt} > now()`,
      ...(hostRef ? [eq(bookingReservations.hostRef, hostRef)] : []),
    )))
    .orderBy(asc(bookingReservations.startsAt));
}

/**
 * Which slots in a window are already taken.
 *
 * Returns the BOOKED intervals rather than the free ones, deliberately: free time
 * is a function of the host's `availability_slots` — which Builderforce already
 * owns and which this module must not re-derive — intersected with what is
 * booked. Returning "free" from here would be a second, quietly divergent answer
 * to a question that table exists to answer.
 */
export async function busyIntervals(db: Db, tenantId: number, serviceId: number, from: Date, to: Date) {
  return db
    .select({
      startsAt: bookingReservations.startsAt,
      endsAt: bookingReservations.endsAt,
      hostRef: bookingReservations.hostRef,
      status: bookingReservations.status,
    })
    .from(bookingReservations)
    .where(scopedToTenant(bookingReservations, tenantId, and(
      eq(bookingReservations.serviceId, serviceId),
      ne(bookingReservations.status, 'cancelled'),
      sql`${bookingReservations.startsAt} < ${to}`,
      sql`${bookingReservations.endsAt} > ${from}`,
    )))
    .orderBy(asc(bookingReservations.startsAt));
}

/** Booking outcomes by service — including no-shows, which are the number that
 *  decides whether to start charging a deposit. */
export async function bookingStats(db: Db, tenantId: number) {
  return db
    .select({
      serviceId: bookingReservations.serviceId,
      total: sql<number>`count(*)::int`,
      confirmed: sql<number>`count(*) filter (where ${bookingReservations.status} = 'confirmed')::int`,
      completed: sql<number>`count(*) filter (where ${bookingReservations.status} = 'completed')::int`,
      cancelled: sql<number>`count(*) filter (where ${bookingReservations.status} = 'cancelled')::int`,
      noShow: sql<number>`count(*) filter (where ${bookingReservations.status} = 'no_show')::int`,
    })
    .from(bookingReservations)
    .where(scopedToTenant(bookingReservations, tenantId))
    .groupBy(bookingReservations.serviceId)
    .orderBy(desc(sql`count(*)`));
}
