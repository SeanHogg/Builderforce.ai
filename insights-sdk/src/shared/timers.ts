/**
 * Timers that never keep a Node process alive. A pending flush or retry is not a
 * reason for a server to stay up; in a browser the handle is a number with no
 * `unref`, so this is a plain `setTimeout` there.
 */

type Handle = ReturnType<typeof setTimeout>;

/** `setTimeout` whose handle is `unref`'d when the host has that (Node). */
export function setUnrefTimeout(callback: () => void, ms: number): Handle {
  const handle = setTimeout(callback, ms);
  (handle as { unref?: () => void }).unref?.();
  return handle;
}

/** A write-outbox scheduler built on {@link setUnrefTimeout}. */
export const unrefScheduler = {
  setTimeout: setUnrefTimeout,
  clearTimeout: (handle: Handle): void => clearTimeout(handle),
};
