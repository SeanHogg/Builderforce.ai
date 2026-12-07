/**
 * Typed top-up amount → cents, and whether it clears the minimum.
 *
 * The minimum comes from the public price card, never from here; this only turns what a person
 * typed into the wallet's minor unit. Both `.` and `,` are accepted as the decimal separator.
 */
import { centsToDecimalString } from '@builderforce/spend-contract';

export function dollarsToCents(input: string): number | null {
  const normalised = input.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalised)) return null;
  return Math.round(Number(normalised) * 100);
}

/** The inverse, for an input field: stored cents as typed dollars ("12.50"); unset is an empty input. */
export function centsToDollarsInput(cents: number | null | undefined): string {
  return cents == null ? '' : centsToDecimalString(cents);
}

export type TopUpCheck =
  | { ok: true; cents: number }
  | { ok: false; reason: 'invalid' | 'below_minimum' };

export function checkTopUp(input: string, minimumCents: number): TopUpCheck {
  const cents = dollarsToCents(input);
  if (cents === null) return { ok: false, reason: 'invalid' };
  if (cents < minimumCents) return { ok: false, reason: 'below_minimum' };
  return { ok: true, cents };
}
