/**
 * A numeric column read as a number. Drizzle returns `numeric` columns as strings and an undeclared value as
 * `null`; the empty string is an undeclared form field. Anything that is not a finite number is `null`, never 0,
 * so a missing figure never reads as a real zero.
 */
export const numOrNull = (v: string | number | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * A finite number from a numeric column or driver string, else null. UNLIKE {@link numOrNull}, the empty string is the
 * number 0 here (`Number('')`), so use it only where a blank cell already meant zero.
 */
export function finiteOrNull(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** The value when it IS a finite number, else null: a numeric string is not parsed (a JSON field that holds a string is not a figure). */
export const finiteNumberOrNull = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
