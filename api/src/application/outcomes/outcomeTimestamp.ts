export function outcomeTimestamp(value: Date | string, dayOnly = false): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const iso = date.toISOString();
  return dayOnly ? iso.slice(0, 10) : iso;
}
