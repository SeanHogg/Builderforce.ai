/** Epoch milliseconds of a stored ISO timestamp, or null when it is missing or unparseable. */
export function parseTimestampMs(value: string | undefined): number | null {
  if (!value) {
    return null;
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}
