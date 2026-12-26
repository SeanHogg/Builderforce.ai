/**
 * The ONE bound on a wait: `work` raced against a time, answered by a fallback or by an error once it is late. Pure of host
 * APIs (Worker, browser, node). `@builderforce/prefetch` re-exports both for its executors' budgets.
 */

/** `work`, or `fallback` once `ms` passes or `work` throws. The timer never outlives the race. */
export async function withinMs<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([work.catch(() => fallback), late]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * `work`, or a rejection with `late()` once `ms` passes — for a caller that must TELL a hung step from a
 * failed one (it reports the hang) rather than carry on with a fallback. `work`'s own failure is passed
 * through unchanged; a failure after the deadline is nobody's to handle. Built on {@link withinMs}.
 */
export async function withinMsOrThrow<T>(work: Promise<T>, ms: number, late: () => Error): Promise<T> {
  const settled = work.then((value) => ({ value }), (error: unknown) => ({ error }));
  const result = await withinMs<{ value: T } | { error: unknown } | undefined>(settled, ms, undefined);
  if (!result) throw late();
  if ('error' in result) throw result.error;
  return result.value;
}
