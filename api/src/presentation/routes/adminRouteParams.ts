/** Parse a `?tenantId=` style query value; null when absent or not a positive number. */
export function parseTenantId(raw: string | undefined): number | null {
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : null;
}
