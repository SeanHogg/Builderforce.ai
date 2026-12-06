/**
 * The DISPATCH WINDOW at the dispatch choke point: how many runs one tenant's triggers may start
 * inside the rolling dispatch window (`TENANT_WINDOWS.dispatch`).
 *
 * Operations no longer run on a clock, so no tick owns a per-tenant budget: every trigger (a lane
 * entry, a webhook, a run settling, an operator action) starts its own sweep. The window lives in
 * the tenant's rate-limiter Durable Object, so the ceiling holds ACROSS triggers. It is applied
 * by `dispatchCloudRunForTask` to AUTONOMOUS dispatch only; a person's Run now is never held to it.
 *
 * The refusal is admission, like the concurrent cap: the caller's ticket stays eligible (or its
 * parked dispatch is retried) and no failed run is left for the circuit breaker to count.
 * FAILS OPEN on any lookup error: the window bounds a burst, it is not a second point of failure.
 */
import type { Env } from '../../env';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { admitTenantWindow } from '../ratelimit/tenantWindows';
import type { AdmissionRefusal } from './dispatchAdmission';

/** Take one slot in the tenant's dispatch window. Null = proceed. */
export async function admitDispatchWindow(env: Env, tenantId: number): Promise<AdmissionRefusal | null> {
  try {
    const verdict = await admitTenantWindow(env, 'dispatch', tenantId);
    if (!verdict || verdict.allowed) return null;
    return {
      code: 'dispatch_window_full',
      limit: verdict.limit,
      resetsAt: verdict.resetsAt,
      message: `This workspace has started its limit of ${verdict.limit} runs in the current dispatch window. The ticket is retried once the window reopens (${verdict.resetsAt}).`,
    };
  } catch (error) {
    reportCaughtError(error, { source: 'application/runtime/dispatchWindow.ts', operation: 'admitDispatchWindow', context: { tenantId } });
    return null;
  }
}
