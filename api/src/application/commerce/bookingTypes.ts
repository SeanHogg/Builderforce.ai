import { StatusError } from '../../domain/shared/errors';

/** `booking_services.mode`. */
export const BOOKING_MODES = ['one_to_one', 'one_to_many', 'round_robin'] as const;
export type BookingMode = (typeof BOOKING_MODES)[number];

/** `booking_reservations.status`. */
export const RESERVATION_STATUSES = ['confirmed', 'cancelled', 'completed', 'no_show'] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export const isBookingMode = (v: unknown): v is BookingMode =>
  typeof v === 'string' && (BOOKING_MODES as readonly string[]).includes(v);
export const isReservationStatus = (v: unknown): v is ReservationStatus =>
  typeof v === 'string' && (RESERVATION_STATUSES as readonly string[]).includes(v);

export class BookingError extends StatusError<400 | 404 | 409> {
  constructor(message: string, status: 400 | 404 | 409 = 400) {
    super(message, status);
    this.name = 'BookingError';
  }
}
