/**
 * How many times each value occurs in `values`, in first-seen order. The ONE counting fold
 * behind every term-frequency map: the résumé lexicon's token counts and the web search
 * index's term frequencies each pass their own tokenizer's output through it.
 */
export function countOccurrences<T>(values: Iterable<T>): Map<T, number> {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}
