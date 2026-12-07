/**
 * The `plan-change-notice` operation: tell every PAID workspace's owners that its plan is
 * changing, and grandfather it until its next renewal.
 *
 * Per tenant, in this order:
 *   1. read the subscription's `current_period_end` from Stripe;
 *   2. stamp `tenants.limits_effective_from` with it, so the tenant keeps its legacy limits until
 *      that instant (`domain/tenant/tenantLimits.ts`), and drop the cached plan snapshot;
 *   3. mail the owners through the TRANSACTIONAL seam (a notice about money they pay ignores the
 *      marketing opt-out) and stamp `plan_change_notified_at`. A workspace with an active Managed
 *      AgentHost add-on is also told that the add-on moves to its new price (`plan-price-migrate`).
 *
 * Deduplicated per tenant on `plan_change_notified_at`: a tenant already noticed is never a
 * candidate again, and a tenant with no reachable owner stays a candidate until one exists (its
 * grandfathering stamp is already in place, so the wait costs nothing). Free and trial tenants
 * have no subscription and are never selected.
 */
import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { Env } from '../../../env';
import { resolveAppBaseUrl } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { tenants } from '../../../infrastructure/database/schema';
import { sendPlanChangeNoticeEmail } from '../../../infrastructure/email/EmailService';
import { sendTransactionalEmail } from '../../email/sendEmail';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { listTenantRecipients } from '../../tenant/tenantRecipients';
import { invalidateTenantPlan } from '../../tenant/tenantPlanCache';
import { getManagedAgentHostSubscription } from '../../tenant/managedAgentHostSubscription';
import { TenantBillingStatus, TenantPlan } from '../../../domain/shared/types';
import { fetchSubscriptionFacts } from './subscriptionFacts';

const OWNER_ROLES = ['owner'] as const;
const PAID_PLANS = [TenantPlan.PRO, TenantPlan.TEAMS] as const;

export interface PlanChangeNoticeResult {
  candidates: number;
  mailed: number;
  stamped: number;
  skipped: number;
  failed: number;
}

/** Pure: whether a tenant row is owed the notice (paid, subscribed, not yet noticed). */
export function isNoticeDue(row: {
  plan: string | null;
  billingStatus: string | null;
  externalSubscriptionId: string | null;
  planChangeNotifiedAt: Date | string | null;
}): boolean {
  return (PAID_PLANS as readonly string[]).includes(row.plan ?? '')
    && row.billingStatus === TenantBillingStatus.ACTIVE
    && !!row.externalSubscriptionId
    && row.planChangeNotifiedAt == null;
}

export async function runPlanChangeNotice(
  env: Env,
  db: Db,
  opts: { batchSize?: number; now?: Date } = {},
): Promise<PlanChangeNoticeResult> {
  const now = opts.now ?? new Date();
  const result: PlanChangeNoticeResult = { candidates: 0, mailed: 0, stamped: 0, skipped: 0, failed: 0 };
  const secretKey = env.STRIPE_SECRET_KEY ?? '';
  if (!secretKey) return result;

  const rows = await db
    .select({ id: tenants.id, plan: tenants.plan, billingStatus: tenants.billingStatus, externalSubscriptionId: tenants.externalSubscriptionId, planChangeNotifiedAt: tenants.planChangeNotifiedAt })
    .from(tenants)
    .where(and(
      inArray(tenants.plan, [...PAID_PLANS]),
      eq(tenants.billingStatus, TenantBillingStatus.ACTIVE),
      isNotNull(tenants.externalSubscriptionId),
      isNull(tenants.planChangeNotifiedAt),
    ))
    .orderBy(asc(tenants.id))
    .limit(opts.batchSize ?? 500);

  const appBaseUrl = resolveAppBaseUrl(env);
  for (const row of rows) {
    if (!isNoticeDue(row)) continue;
    result.candidates++;
    try {
      const facts = await fetchSubscriptionFacts(secretKey, row.externalSubscriptionId!);
      if (!facts) { result.skipped++; continue; }

      await db.update(tenants).set({ limitsEffectiveFrom: new Date(facts.periodEnd), updatedAt: now }).where(eq(tenants.id, row.id));
      await invalidateTenantPlan(env, row.id);
      result.stamped++;

      const recipients = await listTenantRecipients(db, row.id, OWNER_ROLES);
      const managedAgentHost = (await getManagedAgentHostSubscription(db, row.id))?.status === 'active';
      let mailed = 0;
      for (const { email } of recipients) {
        try {
          await sendTransactionalEmail(env, db, email, ({ locale }) => sendPlanChangeNoticeEmail(
            env,
            email,
            { plan: row.plan === TenantPlan.TEAMS ? 'teams' : 'pro', effectiveDate: facts.periodEnd, appBaseUrl, managedAgentHost },
            locale,
          ), { deliveryType: 'plan_change_notice' });
          mailed++;
        } catch (error) {
          reportCaughtError(error, { source: 'application/billing/planChange/planChangeNotice.ts', operation: 'sendNotice', context: { tenantId: row.id } });
        }
      }
      if (mailed > 0) {
        await db.update(tenants).set({ planChangeNotifiedAt: now }).where(eq(tenants.id, row.id));
        result.mailed += mailed;
      } else {
        result.skipped++;
      }
    } catch (error) {
      result.failed++;
      reportCaughtError(error, { source: 'application/billing/planChange/planChangeNotice.ts', operation: 'runPlanChangeNotice', context: { tenantId: row.id } });
    }
  }
  return result;
}
