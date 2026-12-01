/**
 * Single-flight with one trailing run. A call while `run` is in progress never starts a
 * second concurrent run: it joins ONE follow-up run that begins the instant the current one
 * ends (state changed mid-run, so the follow-up must see it). Any number of callers during a
 * run share that follow-up; each caller's promise settles with the run it joined.
 */
export function singleFlight(run: () => Promise<void>): () => Promise<void> {
  let active = false;
  let pending: { promise: Promise<void>; resolve(): void; reject(error: unknown): void } | undefined;

  const begin = (): Promise<void> => {
    active = true;
    return run().finally(() => {
      // Synchronous hand-over: `active` is never false while a follow-up is owed.
      active = false;
      const follow = pending;
      pending = undefined;
      if (follow) begin().then(follow.resolve, follow.reject);
    });
  };

  return () => {
    if (!active) return begin();
    if (!pending) {
      let resolve!: () => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
      pending = { promise, resolve, reject };
    }
    return pending.promise;
  };
}
