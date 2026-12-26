/**
 * Runs `run` over `items` with at most `width` in flight (at least one): a sliding window, never lockstep batches. A
 * rejection rejects the whole call; an aborted `signal` stops new items being taken, and those in flight finish.
 */
export async function forEachLimited<T>(
  items: readonly T[], width: number, run: (item: T) => Promise<void>, signal?: AbortSignal,
): Promise<void> {
  let next = 0;
  const lane = async (): Promise<void> => {
    while (next < items.length && !signal?.aborted) await run(items[next++]!);
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(width, items.length)) }, lane));
}
