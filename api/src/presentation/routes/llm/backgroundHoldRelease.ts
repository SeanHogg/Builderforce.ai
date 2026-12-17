/**
 * Give a wallet hold back OFF the response path — the ONE body behind the credit gate's
 * `releaseHoldInBackground` and the API wallet's `releaseApiHoldInBackground`. Used after a
 * call that wrote no usage row (a thrown dispatch, an undispatched answer). A failure is
 * reported, never thrown — the hold then lapses on its own TTL. A null hold is a no-op.
 */
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';

/** The one wallet read a background release needs. */
export interface HoldReleaseDeps {
  releaseHold(tenantId: number, holdId: string): Promise<unknown>;
}

/**
 * Build a wallet's background hold release: `(c, tenantId, holdId, deps?)`. `deps` defaults
 * to the wallet's production wiring for the request, built when the call omits them.
 */
export function holdReleaser<D extends HoldReleaseDeps>(opts: {
  /** The wallet module, for the error report. */
  source: string;
  /** The wallet's operation name; `.waitUntil` is appended for a missing execution context. */
  operation: string;
  defaultDeps: (c: Context<HonoEnv>) => D;
}): (c: Context<HonoEnv>, tenantId: number, holdId: string | null | undefined, deps?: D) => void {
  const { source, operation } = opts;
  return (c, tenantId, holdId, deps = opts.defaultDeps(c)) => {
    if (!holdId) return;
    const released = deps.releaseHold(tenantId, holdId).then(() => undefined).catch((error) => {
      reportCaughtError(error, { source, operation, context: { tenantId } });
    });
    try { c.executionCtx.waitUntil(released); } catch (error) { /* no execution context: the promise still runs and already reports its own failure */
      reportCaughtError(error, { source, operation: `${operation}.waitUntil`, context: { tenantId } });
    }
  };
}
