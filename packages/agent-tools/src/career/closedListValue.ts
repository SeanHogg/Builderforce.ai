/** A parser for "a trimmed, lower-cased member of a closed list, else `null`". */
export const closedListValue =
  <T extends string>(list: readonly T[]) =>
  (v: unknown): T | null => {
    const claimed = String(v ?? '').trim().toLowerCase();
    return (list as readonly string[]).includes(claimed) ? (claimed as T) : null;
  };
