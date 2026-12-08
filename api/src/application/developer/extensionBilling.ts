/**
 * CLOSING A METERED PERIOD — the second half of PRD 24 §5.4 step 4.
 *
 * `extensionUsage.ts` counts units. This is the only place a unit ever meets a
 * currency: it reads the window since the install's watermark, prices it on the
 * plan the customer agreed to, puts ONE line on the invoice they already receive,
 * credits the publisher through the same rails every other seller is paid
 * through, and moves the watermark.
 *
 * This module is the public path. Closing one install's period is
 * `extensionPeriodClose.ts`, the scheduled sweep over due installs is
 * `extensionBillingSweep.ts`; what stays here is the read-only open-period view and
 * the subscription-state transition.
 *
 * ── WHY THE CHARGE IS AN INVOICE ITEM AND NOT A CHECKOUT ────────────────────
 * The whole Vercel argument (§2.4): every extra invoice is a conversion cliff.
 * A customer who picked a plan once should not be sent to a payment page for
 * $4.12 of API calls a month later. `PaymentProvider.addInvoiceItem` puts a
 * pending line on the subscription invoice they were already going to get, which
 * is what "billed on the tenant's invoice" actually means.
 *
 * ── WHY THE PUBLISHER IS CREDITED AT CLOSE, NOT AT COLLECTION ───────────────
 * PRD 24 §5.4 step 5 says the vendor is paid "on the normal cycle", and that is
 * the honest shape: the platform is the merchant of record, so the collection risk
 * on a customer's card is the platform's, not the vendor's. A vendor whose earning
 * appeared only once a customer's invoice cleared would be carrying a credit risk
 * they cannot see, cannot price and did not agree to.
 *
 * ── THE THREE THINGS THAT MAKE A RE-RUN SAFE ────────────────────────────────
 * A sweep retries. Every step here collides rather than repeats:
 *   · the order number and both ledger references derive from (install, periodEnd);
 *   · the processor gets the same `Idempotency-Key` for the same period;
 *   · the watermark moves only after the close succeeds, and moving it twice is
 *     a no-op because the second pass finds zero units in an empty window.
 */

import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { extensionPackages, tenantExtensionInstalls } from '../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { packagePricing, findPlan } from './extensionPlans';
import { meteredUnits } from './extensionUsage';
import { invalidateInstalls } from './extensionRepository';
import { subscriptionEntitles, meteredChargeCents } from './extensionContract';

export { closeMeteredPeriod } from './extensionPeriodClose';
export { runExtensionBillingSweep } from './extensionBillingSweep';

export interface OpenPeriod {
  installId: string;
  planCode: string | null;
  unitLabel: string;
  units: number;
  includedUnits: number;
  /** What the period would cost if it closed now. The number a customer wants
   *  BEFORE the invoice, which is the whole reason usage billing is frightening. */
  projectedCents: number;
  currency: string;
  since: string | null;
}

/**
 * What one install's open period looks like right now.
 *
 * Read through the SAME pricing function the close uses, so the figure a customer
 * is shown mid-month and the figure they are charged at the end cannot be
 * computed two different ways.
 */
export async function openPeriodFor(
  db: Db,
  tenantId: number,
  installId: string,
): Promise<OpenPeriod | null> {
  const [row] = await db
    .select({ install: tenantExtensionInstalls, pkg: extensionPackages })
    .from(tenantExtensionInstalls)
    .innerJoin(extensionPackages, eq(extensionPackages.id, tenantExtensionInstalls.packageId))
    .where(scopedToTenant(tenantExtensionInstalls, tenantId, eq(tenantExtensionInstalls.id, installId)))
    .limit(1);
  if (!row) return null;

  const pricing = await packagePricing(db, row.pkg);
  const plan = findPlan(pricing.plans, row.install.planCode);
  const units = await meteredUnits(db, tenantId, installId, row.install.meteredSince, new Date());

  return {
    installId,
    planCode: row.install.planCode,
    unitLabel: plan?.unitLabel ?? 'unit',
    units,
    includedUnits: plan?.includedUnits ?? 0,
    projectedCents: plan ? meteredChargeCents(plan, units) : 0,
    currency: pricing.currency,
    since: row.install.meteredSince ? row.install.meteredSince.toISOString() : null,
  };
}

/**
 * Mark an install past due, or bring it back.
 *
 * Called from the payment webhook when a renewal fails or later succeeds. It is a
 * state change and nothing else: `past_due` deliberately keeps the extension
 * working (`subscriptionEntitles`), because switching somebody's payroll
 * integration off the hour their card expired loses the customer AND the vendor.
 * What ends the relationship is a cancellation, which is a decision somebody makes.
 */
export async function setSubscriptionState(
  db: Db,
  env: Env,
  input: { subscriptionRef: string; state: 'active' | 'past_due' | 'cancelled'; currentPeriodEnd?: Date | null },
): Promise<number> {
  const rows = await db
    .update(tenantExtensionInstalls)
    .set({
      subscriptionState: input.state,
      currentPeriodEnd: input.currentPeriodEnd ?? undefined,
      updatedAt: new Date(),
    })
    // Addressed by the PROCESSOR's subscription id, which is what a webhook
    // carries. Cross-tenant because a webhook has no session and no tenant — the
    // subscription ref is the identity, and it is one the processor minted.
    .where(acrossTenants(
      tenantExtensionInstalls,
      'scheduled_sweep',
      eq(tenantExtensionInstalls.subscriptionRef, input.subscriptionRef),
    ))
    .returning({ id: tenantExtensionInstalls.id, tenantId: tenantExtensionInstalls.tenantId });

  // One invalidation per distinct tenant, issued together rather than one await per row.
  await Promise.all([...new Set(rows.map((r) => r.tenantId))].map((tenantId) => invalidateInstalls(env, tenantId)));
  return rows.length;
}

/** Re-exported so a caller reading a period does not need a second import for
 *  the predicate that decides whether the install may still be metered. */
export { subscriptionEntitles };
