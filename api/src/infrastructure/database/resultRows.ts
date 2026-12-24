/**
 * THE rows of a raw `db.execute(sql…)` result, whichever shape the driver answered: the neon HTTP
 * and pool drivers (and PGlite) wrap them in `{ rows }`, which is read first — also when the result
 * is itself an array carrying `rows`; a driver that answers the bare array is read as-is. Anything
 * else — null, or an object with no `rows` — is no rows, never the object cast to an array. Every
 * raw-SQL reader goes through this one function.
 */
export function rowsOf<T>(result: unknown): T[] {
  const rows = (result as { rows?: unknown } | null | undefined)?.rows;
  if (Array.isArray(rows)) return rows as T[];
  return Array.isArray(result) ? (result as T[]) : [];
}

/** The rows a raw `db.execute` write affected (`rowCount`); 0 when the driver reported none. */
export function rowCountOf(result: unknown): number {
  const count = (result as { rowCount?: unknown } | null | undefined)?.rowCount;
  return typeof count === 'number' ? count : 0;
}
