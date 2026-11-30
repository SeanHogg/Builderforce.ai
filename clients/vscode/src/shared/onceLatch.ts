/**
 * A one-shot latch: the returned function answers `true` the first time it is called and
 * `false` every time after. Use it to let something (a toast) happen at most once per
 * latch instance, e.g. once per extension-host session when the latch is module-level.
 */
export function onceLatch(): () => boolean {
  let fired = false;
  return () => {
    if (fired) return false;
    fired = true;
    return true;
  };
}
