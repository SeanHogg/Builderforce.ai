/** Trimmed, non-empty entries in first-seen order, each kept once. */
export function uniqueStringEntries(
  list: Iterable<string | number | null | undefined>,
): string[] {
  const unique = new Set<string>();
  for (const entry of list) {
    const text = String(entry ?? "").trim();
    if (text) {
      unique.add(text);
    }
  }
  return [...unique];
}
