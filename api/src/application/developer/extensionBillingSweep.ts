import { isNotNull, lte, ne, sql } from 'drizzle-orm';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { tenantExtensionInstalls } from '../../infrastructure/database/schema';
import { acrossTenants } from '../../infrastructure/database/tenantScope';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { DAY_MS } from '../../domain/shared/time';
import { closeLoadedPeriod, selectInstallsToClose } from './extensionPeriodClose';

/**
 * How long a metered window runs before it is closed.
 *
 * Thirty days rather than a calendar month, because the window opens when the
 * install does — a workspace that subscribed on the 31st has no monthly anniversary
 * in February, and inventing one is how a period silently doubles in length.
 */
const PERIOD_DAYS = 30;
const PERIOD_MS = PERIOD_DAYS * DAY_MS;

/** Most installs one sweep tick closes. Bounds the cron's subrequest cost. */
const SWEEP_BATCH = 40;

interface BillingSweepResult {
  considered: number;
  closed: number;
  billedCents: number;
  /** Closes that priced and credited but could not reach an invoice. Reported
   *  separately because it is an operator problem, not a customer one. */
  uninvoiced: number;
}

/**
 * Close every metered period that is old enough.
 *
 * ── WHY THE PREDICATE IS `metered_since <= now - 30d` AND NOT A DUE DATE ────
 * A stored `next_billing_at` would be a second fact about the same thing the
 * watermark already says, and the two would disagree the first time a close
 * happened off-cycle (a cancellation does exactly that). The watermark IS the
 * schedule: a period is due when the window that opened at the watermark is old
 * enough, and closing early simply moves it, which re-schedules the next one
 * correctly with nothing to keep in sync.
 *
 * Best-effort per install, like every sweep here: one publisher's unreachable
 * processor must not stop the other thirty-nine closing.
 */
export async function runExtensionBillingSweep(
  env: Env,
  nowMs: number = Date.now(),
  deps: { db?: Db } = {},
): Promise<BillingSweepResult> {
  const db = deps.db ?? buildDatabase(env);
  const cutoff = new Date(nowMs - PERIOD_MS);

  // ONE joined read for the whole page: each close gets its install, package and buyer
  // handed to it rather than re-reading them per install.
  const due = await selectInstallsToClose(db)
    .where(acrossTenants(
      tenantExtensionInstalls,
      'scheduled_sweep',
      // `subscription_state <> 'none'` matches the partial index this read exists
      // for (`idx_tenant_extension_installs_billing`), so the scan is over paid
      // installs rather than over every install ever made.
      ne(tenantExtensionInstalls.subscriptionState, 'none'),
      // And a CANCELLED install is finished with. `cancelPlan` closes its open
      // period before it sets the state — and fails the cancellation outright if
      // that close throws — so there is nothing left here to bill. Without this
      // predicate every cancelled install would be re-read every thirty days
      // forever, to move a watermark over an empty window: a queue that only
      // grows, doing nothing, in front of the installs that do need closing.
      ne(tenantExtensionInstalls.subscriptionState, 'cancelled'),
      isNotNull(tenantExtensionInstalls.meteredSince),
      lte(tenantExtensionInstalls.meteredSince, cutoff),
      sql`${tenantExtensionInstalls.disabledAt} is null`,
    ))
    .orderBy(tenantExtensionInstalls.meteredSince)
    .limit(SWEEP_BATCH);

  const result: BillingSweepResult = { considered: due.length, closed: 0, billedCents: 0, uninvoiced: 0 };
  // Closes stay sequential on purpose: each places a payment-processor call, and the
  // page is bounded by SWEEP_BATCH to cap the cron's subrequest cost.
  for (const loaded of due) {
    try {
      const close = await closeLoadedPeriod(db, env, loaded);
      if (!close) continue;
      if (close.billed) {
        result.closed += 1;
        result.billedCents += close.chargeCents;
        if (close.invoiceItemFailed) result.uninvoiced += 1;
      }
    } catch (error) {
      reportCaughtError(error, {
        source: 'application/developer/extensionBillingSweep.ts',
        operation: `runExtensionBillingSweep:${loaded.install.id}`,
      });
    }
  }
  return result;
}
