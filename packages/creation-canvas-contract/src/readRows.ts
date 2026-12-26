/** The readable rows of a stored list: at most `max` entries are looked at, and an entry `read` refuses is dropped. */
export function readRows<T>(value: unknown, max: number, read: (raw: unknown) => T | null): T[] {
  return (Array.isArray(value) ? value.slice(0, max) : [])
    .map((raw) => read(raw))
    .filter((row): row is T => row != null);
}
