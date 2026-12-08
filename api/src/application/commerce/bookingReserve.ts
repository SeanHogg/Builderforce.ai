/**
 * Taking and changing a reservation. The overlap check and the insert share ONE
 * transaction (see the `bookings.ts` module docstring for why), and the window
 * tested is widened by the service's buffer.
 */

import { and, eq, ne, sql } from 'drizzle-orm';
import { inTransaction, type Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { bookingHosts, bookingReservations, bookingServices } from '../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { recordActivity, type ActorIdentity } from '../activity/activityLog';
import { registerObject } from '../kernel/ObjectRegistry';
import { provisionConfirmedAdvisory } from './advisoryProvisioning';
import { BookingError, RESERVATION_STATUSES, isReservationStatus, type ReservationStatus } from './bookingTypes';

/**
 * Take a slot.
 *
 * The overlap check and the insert are in ONE transaction — see the module
 * docstring; a check-then-insert outside a transaction is the race that produces
 * two people in the same slot, and it will happen the first time two people click
 * at once.
 *
 * The window tested is widened by the service's buffer on both sides so that
 * `buffer_min` is enforced rather than merely displayed. Cancelled reservations
 * are excluded from the check: a cancelled slot is free, which is the entire
 * point of cancelling.
 */
export async function reserve(
  db: Db,
  env: Env,
  tenantId: number,
  actor: ActorIdentity,
  input: {
    serviceId: number;
    startsAt: Date;
    hostRef?: string | null;
    bookerRef?: string | null;
    bookerEmail?: string | null;
    timezone?: string;
  },
) {
  const [service] = await db
    .select()
    .from(bookingServices)
    .where(scopedToTenant(bookingServices, tenantId, eq(bookingServices.id, input.serviceId)))
    .limit(1);
  if (!service) throw new BookingError('service not found', 404);
  if (!input.bookerRef && !input.bookerEmail) {
    throw new BookingError('a reservation needs a bookerRef or a bookerEmail');
  }

  const endsAt = new Date(input.startsAt.getTime() + service.durationMin * 60_000);
  if (endsAt <= input.startsAt) throw new BookingError('the service duration must be positive');

  const bufferMs = service.bufferMin * 60_000;
  const windowStart = new Date(input.startsAt.getTime() - bufferMs);
  const windowEnd = new Date(endsAt.getTime() + bufferMs);

  const inserted = await inTransaction(db, async (tx) => {
    // Half-open overlap: back-to-back bookings are allowed, genuine overlap is not.
    const clash = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(bookingReservations)
      .where(scopedToTenant(bookingReservations, tenantId, and(
        eq(bookingReservations.serviceId, input.serviceId),
        ne(bookingReservations.status, 'cancelled'),
        ...(input.hostRef ? [eq(bookingReservations.hostRef, input.hostRef)] : []),
        sql`${bookingReservations.startsAt} < ${windowEnd}`,
        sql`${bookingReservations.endsAt} > ${windowStart}`,
      )));

    // Counted, not existence-tested: a one_to_many service admits `capacity`
    // concurrent bookings of the same slot.
    if ((clash[0]?.n ?? 0) >= service.capacity) {
      throw new BookingError('that slot is no longer available', 409);
    }

    const [row] = await tx
      .insert(bookingReservations)
      .values({
        tenantId,
        serviceId: input.serviceId,
        hostRef: input.hostRef ?? null,
        bookerRef: input.bookerRef ?? null,
        bookerEmail: input.bookerEmail ?? null,
        startsAt: input.startsAt,
        endsAt,
        timezone: input.timezone ?? 'UTC',
        status: 'confirmed',
      })
      .returning();
    return row;
  });
  if (!inserted) throw new BookingError('could not reserve the slot');

  const registered = await registerObject(db, env, {
    tenantId, kind: 'booking', refId: inserted.id, domain: 'commerce',
    title: `${service.name} — ${input.startsAt.toISOString()}`,
  });
  const [row] = await db
    .update(bookingReservations)
    .set({ objectId: registered.id, updatedAt: new Date() })
    .where(scopedToTenant(bookingReservations, tenantId, eq(bookingReservations.id, inserted.id)))
    .returning();
  if (!row) throw new BookingError('could not reserve the slot');

  await recordActivity(env, db, {
    tenantId, actor, verb: 'booking.reserved',
    targetType: 'booking', targetId: String(row.id), objectId: registered.id,
    metadata: { service: service.name, startsAt: input.startsAt.toISOString(), hostRef: input.hostRef ?? null },
  });
  return row;
}

/**
 * THE booking guard for a host-bound reservation: the service is active, the
 * person is an active host of it, and (when given) it lives in `tenantId`.
 * Returns the service's tenant — where the reservation must be written. Both
 * Marketplace Book ({@link reserveForHost}) and continue-with-advisor go through
 * it, so a deactivated service or a removed host cannot be booked by either door.
 */
export async function activeHostedServiceTenant(
  db: Db,
  hostRef: string,
  serviceId: number,
  tenantId?: number,
): Promise<number> {
  const ref = hostRef.trim().slice(0, 64);
  if (!ref) throw new BookingError('host not found', 404);
  const [hosted] = await db
    .select({ tenantId: bookingServices.tenantId })
    .from(bookingServices)
    .innerJoin(bookingHosts, eq(bookingHosts.serviceId, bookingServices.id))
    .where(acrossTenants(
      bookingServices,
      'public_catalogue',
      eq(bookingServices.id, serviceId),
      eq(bookingServices.isActive, true),
      eq(bookingHosts.hostRef, ref),
      eq(bookingHosts.isActive, true),
      ...(tenantId != null ? [eq(bookingServices.tenantId, tenantId)] : []),
    ))
    .limit(1);
  if (!hosted) throw new BookingError('That service is not offered by this person.', 404);
  return hosted.tenantId;
}

/**
 * Marketplace Book: a founder reserves a published talent's service.
 *
 * The listing bind is `booking_hosts.host_ref` = the talent's user id. The
 * reservation is written in the SERVICE's tenant (the advisor's workspace),
 * not the booker's — otherwise overlap would be checked in the wrong calendar
 * and {@link reserve}'s 409 would never fire for the person who actually hosts.
 *
 * `scope.tenantId` pins the service to a known tenant (continue-with-advisor
 * books the tenant the completed session lived in, not whatever the catalogue
 * would resolve).
 */
export async function reserveForHost(
  db: Db,
  env: Env,
  actor: ActorIdentity,
  hostRef: string,
  input: {
    serviceId: number;
    startsAt: Date;
    bookerRef?: string | null;
    bookerEmail?: string | null;
    timezone?: string;
  },
  scope: { tenantId?: number } = {},
) {
  const ref = hostRef.trim().slice(0, 64);
  const tenantId = await activeHostedServiceTenant(db, ref, input.serviceId, scope.tenantId);
  const reserved = await reserve(db, env, tenantId, actor, {
    serviceId: input.serviceId,
    startsAt: input.startsAt,
    hostRef: ref,
    bookerRef: input.bookerRef ?? null,
    bookerEmail: input.bookerEmail ?? null,
    timezone: input.timezone,
  });
  // A1: confirmed 1:1 only. The helper no-ops group and round-robin, and a
  // thread/calendar failure must not un-confirm the reservation.
  await provisionConfirmedAdvisory(db, env, reserved);
  return reserved;
}

/**
 * Change a reservation's status.
 *
 * `cancelled` frees the slot, which is why {@link reserve} excludes it — and why
 * this is the only path that sets it, rather than a generic patch that could set
 * `completed` on something that never happened.
 */
export async function setReservationStatus(
  db: Db,
  env: Env,
  tenantId: number,
  actor: ActorIdentity,
  id: number,
  status: ReservationStatus,
) {
  if (!isReservationStatus(status)) {
    throw new BookingError(`status must be one of: ${RESERVATION_STATUSES.join(', ')}`);
  }
  const [row] = await db
    .update(bookingReservations)
    .set({ status, updatedAt: new Date() })
    .where(scopedToTenant(bookingReservations, tenantId, eq(bookingReservations.id, id)))
    .returning();
  if (!row) throw new BookingError('reservation not found', 404);

  await recordActivity(env, db, {
    tenantId, actor, verb: `booking.${status}`,
    targetType: 'booking', targetId: String(id),
    metadata: { startsAt: row.startsAt.toISOString() },
  });
  return row;
}
