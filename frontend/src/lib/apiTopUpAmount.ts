/**
 * Typed top-up amount → cents, and whether it clears the minimum.
 *
 * The minimum comes from the public price card, never from here; this only turns what a person
 * typed into the wallet's minor unit. Both `.` and `,` are accepted as the decimal separator.
 */
export function dollarsToCents(input: string): number | null {
  const normalised = input.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalised)) return null;
  return Math.round(Number(normalised) * 100);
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
