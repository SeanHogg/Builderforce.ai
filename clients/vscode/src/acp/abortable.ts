/** Thrown by {@link rejectOnAbort} when the signal fires first. */
export class AbortedError extends Error {
  constructor() {
    super("aborted");
    this.name = "AbortedError";
  }
}

/** `work`, or a rejection with {@link AbortedError} the moment `signal` aborts (the work itself is not cancelled: the caller stops what it started). */
export function rejectOnAbort<T>(work: Promise<T>, signal: AbortSignal, onAbort?: () => void): Promise<T> {
  if (signal.aborted) {
    onAbort?.();
    return Promise.reject(new AbortedError());
  }
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => {
      onAbort?.();
      reject(new AbortedError());
    };
    signal.addEventListener("abort", abort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

/**
 * `work`, but once `signal` has aborted it is waited for at most `graceMs`: past that `onTimeout` runs (the caller stops the process)
 * and the answer is `onTimeoutValue`, so a cancelled turn always settles.
 */
export function withCancelGrace<T>(work: Promise<T>, signal: AbortSignal, graceMs: number, onTimeout: () => void, onTimeoutValue: T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = (): void => {
      timer = setTimeout(() => {
        onTimeout();
        resolve(onTimeoutValue);
      }, graceMs);
    };
    if (signal.aborted) arm();
    else signal.addEventListener("abort", arm, { once: true });
    work.then(resolve, reject).finally(() => {
      if (timer) clearTimeout(timer);
      signal.removeEventListener("abort", arm);
    });
  });
}
