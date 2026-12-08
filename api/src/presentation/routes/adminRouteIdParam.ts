/**
 * A numeric `:id` path parameter: the number, or null when it is not finite.
 * The personas and project-governance admin routes answered 400 'Invalid id'
 * from the same `Number(...)` + `isFinite` check; this is that check, once.
 */
export function finiteIdParam(raw: string | undefined): number | null {
  const id = Number(raw);
  return Number.isFinite(id) ? id : null;
}

/**
 * A row `:id` as the privacy-request and newsletter-template routes always read
 * it: finite and above zero. A fraction (1.5) passes — it is then simply a row
 * that does not exist (404), not a malformed request (400).
 */
export function positiveFiniteIdParam(raw: string | undefined): number | null {
  const id = Number(raw);
  return Number.isFinite(id) && id > 0 ? id : null;
}

/**
 * A tenant `:id` as the tenant override routes always read it: any non-zero,
 * non-NaN number. Zero and junk are 400; a negative id passes and is then a
 * tenant that does not exist (404).
 */
export function nonZeroIdParam(raw: string | undefined): number | null {
  const id = Number(raw);
  return id ? id : null;
}
