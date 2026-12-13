/**
 * Conversion between an ISO instant and the value of an `<input type="datetime-local">`.
 *
 * The input holds `YYYY-MM-DDTHH:mm` in the reader's own zone with no zone marker; the
 * API speaks ISO (UTC). One conversion each way lives here so no form has to know —
 * and none re-derives it (`toISOString()` alone renders in UTC, the offset bug).
 */

/** THE formula: a Date's local fields as `YYYY-MM-DDTHH:mm`. */
export function dateToLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** An instant as the local `YYYY-MM-DDTHH:mm` an input expects; '' when absent/invalid. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : dateToLocalInput(date);
}

/** The top of the next hour, local — the default time for a booking form. */
export function nextHourLocalInput(now: Date = new Date()): string {
  const d = new Date(now.getTime());
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return dateToLocalInput(d);
}

/** A local input value back to an ISO instant; null when empty/invalid. */
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
