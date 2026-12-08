/**
 * Closing ONE metered period on ONE install: price the window since the install's
 * watermark, credit the publisher, put one line on the customer's invoice and move the
 * watermark. The header of `extensionBilling.ts` explains why each step is shaped as it
 * is (invoice item not checkout, publisher credited at close, and the re-run safety).
 */

import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import {
  extensionPackages,
  extensionVersions,
  tenantExtensionInstalls,
  tenants,
} from '../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant } from '../../infrastructure/database/tenantScope';
import { buildPaymentProvider } from '../../infrastructure/payment';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { packagePricing, findPlan } from './extensionPlans';
import { meteredUnits } from './extensionUsage';
import { recordExtensionSale, usageOccurrence } from './extensionEarnings';
import { meteredChargeCents, planMeters } from './extensionContract';

export interface PeriodClose {
  installId: string;
  units: number;
  chargeCents: number;
  /** False when there was nothing to bill — the normal outcome inside an
   *  allowance. Distinguished from a failure so a sweep can report honestly. */
  billed: boolean;
  /** Null when the charge could not be placed on an invoice. The money is still
   *  recorded as owed — see `invoiceItemFailed`. */
  invoiceItemId: string | null;
  /** Set when the units were priced and credited but could not be invoiced: no
   *  Stripe customer on the workspace, or payments unconfigured here. */
  invoiceItemFailed: string | null;
}

/**
 * Close the open metered period on one install.
 *
 * Safe to call at any time and from anywhere — cancellation calls it so a
 * customer cannot get a free month by cancelling on its last day, and the sweep
 * calls it when the window is old enough. Closing early is not a partial month
 * that gets billed twice: the watermark moves to exactly where the sum stopped.
 */
export async function closeMeteredPeriod(
  db: Db,
  env: Env,
  installId: string,
): Promise<PeriodClose | null> {
  // Cross-tenant: the sweep has no tenant of its own, and a close is addressed by
  // the install rather than by the workspace it belongs to. `scheduled_sweep` is
  // the reason exactly — this runs with no session and no caller.
  const [row] = await selectInstallsToClose(db)
    .where(acrossTenants(
      tenantExtensionInstalls,
      'scheduled_sweep',
      eq(tenantExtensionInstalls.id, installId),
    ))
    .limit(1);
  if (!row) return null;
  return closeLoadedPeriod(db, env, row);
}

/** The install + package + version + buyer a close needs, in ONE joined read, so a sweep
 *  loads a whole page of installs with one query instead of one read per install. */
export function selectInstallsToClose(db: Db) {
  return db
    .select({
      install: tenantExtensionInstalls,
      pkg: extensionPackages,
      version: extensionVersions,
      buyer: tenants,
    })
    .from(tenantExtensionInstalls)
    .innerJoin(extensionPackages, eq(extensionPackages.id, tenantExtensionInstalls.packageId))
    .innerJoin(extensionVersions, eq(extensionVersions.id, tenantExtensionInstalls.versionId))
    .innerJoin(tenants, eq(tenants.id, tenantExtensionInstalls.tenantId));
}

export interface InstallToClose {
  install: typeof tenantExtensionInstalls.$inferSelect;
  pkg: typeof extensionPackages.$inferSelect;
  version: typeof extensionVersions.$inferSelect;
  buyer: typeof tenants.$inferSelect;
}

export async function closeLoadedPeriod(db: Db, env: Env, row: InstallToClose): Promise<PeriodClose | null> {
  const { install, pkg, buyer } = row;
  // `none` means a free install and there is nothing to meter. A `cancelled` one
  // is closed on the way out (see `cancelPlan`) and must not be closed again
  // afterwards, which the empty window below would make a no-op anyway — but
  // refusing here keeps the sweep from reading rows it can never bill.
  if (install.subscriptionState === 'none') return null;

  const pricing = await packagePricing(db, pkg);
  const plan = findPlan(pricing.plans, install.planCode);
  if (!plan || !planMeters(plan)) {
    // The publisher removed or de-metered the plan this customer is on. Their
    // `plan_code` is NOT rewritten — see `setPackagePlans` — so the honest action
    // is to bill nothing and move the watermark, which stops usage accruing
    // against a price that no longer exists rather than guessing a new one.
    await moveWatermark(db, install.tenantId, install.id, new Date());
    return { installId: install.id, units: 0, chargeCents: 0, billed: false, invoiceItemId: null, invoiceItemFailed: null };
  }

  const periodEnd = new Date();
  const units = await meteredUnits(db, install.tenantId, install.id, install.meteredSince, periodEnd);
  const chargeCents = meteredChargeCents(plan, units);

  if (chargeCents <= 0) {
    // Inside the allowance, or no usage at all. The watermark still moves —
    // included units are included in THIS period, and carrying them forward would
    // give a quiet month's allowance away to a busy one.
    await moveWatermark(db, install.tenantId, install.id, periodEnd);
    return { installId: install.id, units, chargeCents: 0, billed: false, invoiceItemId: null, invoiceItemFailed: null };
  }

  // THE OCCURRENCE IS THE WINDOW, NOT THE INSTANT.
  //
  // Deriving it from `periodEnd` (i.e. from `now`) would give a retry a few
  // seconds later a DIFFERENT key, and the whole idempotency argument in the
  // header would be worth nothing — the customer would be billed twice for one
  // month. The watermark is the stable identity of the OPEN PERIOD: it does not
  // move until this close succeeds, so every attempt at the same period composes
  // the same key, and the next period gets a new one for free.
  const windowStart = install.meteredSince ? install.meteredSince.getTime() : 0;
  const occurrence = usageOccurrence(install.id, windowStart);
  const billableUnits = Math.max(0, units - plan.includedUnits);
  const description = `${pkg.name} — ${billableUnits} ${plan.unitLabel}${billableUnits === 1 ? '' : 's'}`;

  const sale = await recordExtensionSale(db, env, {
    buyerTenantId: install.tenantId,
    buyerUserRef: install.installedByUserId,
    buyerEmail: null,
    publisherTenantId: pkg.tenantId,
    catalogItemId: pricing.catalogItemId,
    description,
    amountCents: chargeCents,
    currency: pricing.currency,
    kind: 'usage',
    occurrence,
    providerRef: null,
  });
  // Null means this exact period already settled. The watermark may still be
  // behind (that is how a retry gets here), so it is moved and nothing is
  // charged a second time.
  if (!sale) {
    await moveWatermark(db, install.tenantId, install.id, periodEnd);
    return { installId: install.id, units, chargeCents, billed: false, invoiceItemId: null, invoiceItemFailed: null };
  }

  let invoiceItemId: string | null = null;
  let invoiceItemFailed: string | null = null;
  if (!buyer.externalCustomerId) {
    // The usage is real and the publisher has been credited; the platform simply
    // has nowhere to put the line. Recorded as a named failure rather than
    // swallowed, because somebody still owes for it and the order row above says
    // so — `status: 'pending'` is exactly that statement.
    invoiceItemFailed = 'no_billing_customer';
  } else {
    try {
      const item = await buildPaymentProvider(env).addInvoiceItem({
        externalCustomerId: buyer.externalCustomerId,
        amountCents: chargeCents,
        currency: pricing.currency,
        // The line the CUSTOMER reads. It names the extension and the units,
        // because "Builderforce — $4.12" is a line they have to ring somebody about.
        description,
        metadata: {
          purchaseKind: 'extension_usage',
          installId: install.id,
          packageSlug: pkg.slug,
          orderId: String(sale.orderId),
          units: String(billableUnits),
        },
        idempotencyKey: occurrence,
      });
      invoiceItemId = item?.itemId ?? null;
      if (!item) invoiceItemFailed = 'payments_not_configured';
    } catch (error) {
      invoiceItemFailed = error instanceof Error ? error.message.slice(0, 200) : 'invoice_item_failed';
      reportCaughtError(error, {
        source: 'application/developer/extensionPeriodClose.ts',
        operation: `addInvoiceItem:${install.id}`,
      });
    }
  }

  await db
    .update(tenantExtensionInstalls)
    .set({ meteredSince: periodEnd, lastOrderId: sale.orderId, updatedAt: new Date() })
    .where(scopedToTenant(tenantExtensionInstalls, install.tenantId, eq(tenantExtensionInstalls.id, install.id)));

  return { installId: install.id, units, chargeCents, billed: true, invoiceItemId, invoiceItemFailed };
}

/** Move the metering watermark. Scoped per statement, as the guard's rule requires. */
async function moveWatermark(db: Db, tenantId: number, installId: string, to: Date): Promise<void> {
  await db
    .update(tenantExtensionInstalls)
    .set({ meteredSince: to, updatedAt: new Date() })
    .where(scopedToTenant(tenantExtensionInstalls, tenantId, eq(tenantExtensionInstalls.id, installId)));
}
