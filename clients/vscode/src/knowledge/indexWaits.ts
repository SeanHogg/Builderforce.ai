/**
 * The indexer's waiting gates share ONE poll loop: ask `condition` now, and while it is false sleep `pollMs` on the clock and ask
 * again. Resolves true once the condition holds; false when `isDisposed` says the owner is gone (the wait ends, nothing proceeds).
 */

import type { Clock } from "./indexBudget";

export async function waitUntil(clock: Clock, pollMs: number, isDisposed: () => boolean, condition: () => boolean): Promise<boolean> {
  while (!isDisposed()) {
    if (condition()) return true;
    await new Promise<void>((resolve) => { clock.setTimeout(resolve, pollMs); });
  }
  return false;
}
