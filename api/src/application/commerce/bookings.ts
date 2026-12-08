/**
 * Scheduling — services, hosts and reservations (PRD 19 §9).
 *
 * This module is the public path; the code lives in one module per responsibility:
 * `bookingTypes` (modes, statuses, BookingError), `bookingCatalog` (services and hosts),
 * `bookingReserve` (taking and changing a reservation) and `bookingDiary` (read views).
 *
 * ── §2 ROW 5 SAYS BURNRATEOS WINS THIS ONE ──────────────────────────────────
 * The capability-ownership register is explicit: bookings are **BurnRateOS
 * (richer)** and hired.video's are dropped. Builderforce had no scheduling
 * product at all — only `availability_slots`, which is the raw "when is somebody
 * free" table read by interviews and ceremonies. So this is the one place in the
 * merge where the incoming side is the mature one, and the shape it brings is
 * kept whole rather than trimmed to fit.
 *
 * What Builderforce contributes is what it already owns and BurnRateOS would have
 * duplicated: `availability_slots` stays the single source of "free", and
 * `objects` registration makes a reservation addressable like everything else.
 *
 * ── DOUBLE BOOKING IS PREVENTED BY THE WRITE, NOT BY THE UI ─────────────────
 * There is no exclusion constraint on `booking_reservations`, so overlap has to
 * be refused by {@link reserve} — and it is refused inside a transaction, because
 * a check-then-insert outside one is exactly the race that produces two people in
 * the same slot. The overlap predicate is the standard half-open one
 * (`existing.starts_at < new.ends_at AND existing.ends_at > new.starts_at`), so
 * a booking that starts precisely when another ends is allowed rather than
 * rejected — back-to-back meetings are the normal case, not a conflict.
 *
 * ── BUFFERS BELONG TO THE SERVICE, AND ARE APPLIED HERE ─────────────────────
 * `booking_services.buffer_min` exists so a host is not booked wall-to-wall. It
 * only works if the OVERLAP CHECK includes it, which is why {@link reserve}
 * widens the window it tests by the buffer on both sides rather than merely
 * displaying the buffer to a booker.
 *
 * ── CAPACITY IS PER SLOT, NOT PER SERVICE ───────────────────────────────────
 * A `one_to_many` service (a webinar, office hours) has `capacity > 1`, and the
 * cap applies to concurrent bookings of the SAME slot. So the overlap check
 * counts rather than existence-tests, and rejects only when the count has reached
 * capacity.
 */

export {
  BOOKING_MODES,
  RESERVATION_STATUSES,
  BookingError,
  isBookingMode,
  isReservationStatus,
  type BookingMode,
  type ReservationStatus,
} from './bookingTypes';
export { addHost, createService, listServices, listServicesForHost, serviceHosts } from './bookingCatalog';
export { activeHostedServiceTenant, reserve, reserveForHost, setReservationStatus } from './bookingReserve';
export { bookingStats, busyIntervals, upcoming } from './bookingDiary';
