/** Booking services and their hosts — what can be booked, and by whom it is hosted. */

import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { bookingHosts, bookingServices } from '../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { BOOKING_MODES, BookingError, isBookingMode, type BookingMode } from './bookingTypes';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const SERVICE_COLUMNS = {
  id: bookingServices.id,
  slug: bookingServices.slug,
  name: bookingServices.name,
  description: bookingServices.description,
  durationMin: bookingServices.durationMin,
  bufferMin: bookingServices.bufferMin,
  priceCents: bookingServices.priceCents,
  currency: bookingServices.currency,
  mode: bookingServices.mode,
  capacity: bookingServices.capacity,
};

export async function listServices(db: Db, tenantId: number) {
  return db
    .select({
      ...SERVICE_COLUMNS,
      hostCount: sql<number>`(
        select count(*)::int from ${bookingHosts}
        where ${bookingHosts.serviceId} = ${bookingServices.id} and ${bookingHosts.isActive}
      )`,
    })
    .from(bookingServices)
    .where(scopedToTenant(bookingServices, tenantId))
    .orderBy(asc(bookingServices.name));
}

/**
 * Marketplace bind: the talent listing is the person, and the person hosts
 * services via `booking_hosts.host_ref` (their user id). The founder's tenant
 * is the wrong calendar — this is acrossTenants on purpose, filtered by host
 * rather than by the viewer.
 *
 * Tenant id is selected so the query is explicit about crossing tenants, and
 * stripped before return so the listing does not leak the advisor's workspace.
 */
export async function listServicesForHost(db: Db, hostRef: string) {
  const ref = hostRef.trim().slice(0, 64);
  if (!ref) return [];
  const rows = await db
    .select({
      ...SERVICE_COLUMNS,
      tenantId: bookingServices.tenantId,
    })
    .from(bookingServices)
    .innerJoin(bookingHosts, eq(bookingHosts.serviceId, bookingServices.id))
    .where(acrossTenants(
      bookingServices,
      'public_catalogue',
      eq(bookingHosts.hostRef, ref),
      eq(bookingHosts.isActive, true),
      eq(bookingServices.isActive, true),
    ))
    .orderBy(asc(bookingServices.name));
  return rows.map(({ tenantId: _tenantId, ...service }) => service);
}

export async function createService(
  db: Db,
  tenantId: number,
  input: { slug: string; name: string; description?: string | null; durationMin?: number; bufferMin?: number; priceCents?: number; currency?: string; mode?: BookingMode; capacity?: number },
) {
  const slug = input.slug.trim().toLowerCase();
  if (!SLUG.test(slug) || slug.length > 160) {
    throw new BookingError('slug must be lowercase alphanumeric words separated by single hyphens');
  }
  const mode = input.mode ?? 'one_to_one';
  if (!isBookingMode(mode)) throw new BookingError(`mode must be one of: ${BOOKING_MODES.join(', ')}`);

  const capacity = input.capacity ?? 1;
  if (mode === 'one_to_one' && capacity !== 1) {
    throw new BookingError('a one_to_one service has capacity 1 — use one_to_many for a group session');
  }
  if (capacity < 1) throw new BookingError('capacity must be at least 1');
  if ((input.durationMin ?? 30) <= 0) throw new BookingError('durationMin must be positive');

  const [existing] = await db
    .select({ id: bookingServices.id })
    .from(bookingServices)
    .where(scopedToTenant(bookingServices, tenantId, eq(bookingServices.slug, slug)))
    .limit(1);
  if (existing) throw new BookingError(`a service already uses /${slug}`, 409);

  const [row] = await db
    .insert(bookingServices)
    .values({
      tenantId,
      slug,
      name: input.name.trim().slice(0, 200),
      description: input.description ?? null,
      durationMin: input.durationMin ?? 30,
      bufferMin: input.bufferMin ?? 0,
      priceCents: input.priceCents ?? 0,
      currency: input.currency ?? 'USD',
      mode,
      capacity,
    })
    .returning();
  if (!row) throw new BookingError('could not create the service');
  return row;
}

/** Attach a host. `priority` orders round-robin assignment; `connection_id`
 *  points at the calendar this host's availability syncs from. */
export async function addHost(
  db: Db,
  tenantId: number,
  serviceId: number,
  input: { hostRef: string; timezone?: string; priority?: number; connectionId?: number | null },
) {
  const [row] = await db
    .insert(bookingHosts)
    .values({
      tenantId,
      serviceId,
      hostRef: input.hostRef.trim().slice(0, 64),
      timezone: input.timezone ?? 'UTC',
      priority: input.priority ?? 0,
      connectionId: input.connectionId ?? null,
    })
    .returning();
  if (!row) throw new BookingError('could not add the host');
  return row;
}

export async function serviceHosts(db: Db, tenantId: number, serviceId: number) {
  return db
    .select()
    .from(bookingHosts)
    .where(scopedToTenant(bookingHosts, tenantId, and(
      eq(bookingHosts.serviceId, serviceId),
      eq(bookingHosts.isActive, true),
    )))
    .orderBy(asc(bookingHosts.priority));
}
