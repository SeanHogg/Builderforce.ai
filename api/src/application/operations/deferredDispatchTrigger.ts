/**
 * The ONE event trigger of `deferred-dispatch` outside run settle (docs/specs/zero-cost-platform.md §3.1).
 *
 * Parked one-shot dispatches wait for free capacity. Nothing runs on a clock, so they are retried
 * whenever work may have moved: a run settling (`buildRuntimeService`), a ticket landing in a lane
 * (`laneEntryTrigger`), and every `signalPendingWork` site (through `workIndicators`). Each of those
 * calls this rather than naming the operation itself; the operation's `minIntervalMs` collapses a burst.
 *
 * Takes the narrow indicator env so `signalPendingWork` callers need not hold the Worker's full env:
 * `triggerOperation` does nothing when no database is bound, so a narrower env is a no-op, not an error.
 */
import type { Env } from '../../env';
import { triggerOperation, type WaitUntilPort } from './triggerOperation';

export const DEFERRED_DISPATCH_KEY = 'deferred-dispatch';

export function triggerDeferredDispatch(env: Pick<Env, 'AUTH_CACHE_KV'> & Partial<Env>, ctx?: WaitUntilPort | null): Promise<void> {
  return triggerOperation(env as Env, ctx, DEFERRED_DISPATCH_KEY, 'event');
}
