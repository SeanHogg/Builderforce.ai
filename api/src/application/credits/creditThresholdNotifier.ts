/**
 * The 80% / 100% AI-credit emails to a workspace's owners (zero-cost-platform §2.1), checked at
 * debit time — the storage-cap notice's twin, through the same owner-notice policy
 * (`notifications/ownerThresholdNotice`).
 *
 * "Used" is read off the wallet: the share of the monthly allowance (per-seat credits x seats) the
 * balance no longer covers. 80% = the balance is down to a fifth of the allowance; 100% = it is at
 * zero, which is exactly when paid models stop. A workspace holding bought packs above its
 * allowance is under 0% and is not mailed.
 *
 * CHEAP ON THE HOT PATH. The debit is per model call, so nothing here may cost a database read per
 * call: a check runs at most once a minute per tenant per isolate ({@link firstInWindow}), the
 * month's "already mailed" stamps are cache markers (L1 + KV, no Neon), and a tenant already told
 * about 100% this month stops before any read. Only a check that gets past both reads the (cached)
 * plan row, seat count and balance. KV is eventually consistent, so two isolates racing on the
 * same crossing could each mail once — the price of keeping the ledger path free of a stamp table.
 */
import type { Env } from '../../env';
import { resolveAppBaseUrl } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { firstInWindow } from '../../infrastructure/cache/firstInWindow';
import { peekCached, setCached } from '../../infrastructure/cache/readThroughCache';
import { sendCreditCapNoticeEmail } from '../../infrastructure/email/EmailService';
import { resolveAiCreditsMonthly } from '../../domain/tenant/PlanLimits';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { effectivePlanOf, limitsInputOf, loadTenantPlanRow } from '../tenant/tenantPlanSnapshot';
import { seatsFor } from '../storage/tenantStorageCap';
import { mailTenantOwners, usageThresholdDue, type UsageThreshold } from '../notifications/ownerThresholdNotice';
import { creditBalance } from './creditLedger';

/** At most one threshold check per tenant per window (per isolate; KV across isolates). */
export const CREDIT_NOTICE_CHECK_SECONDS = 60;
/** A month's stamp outlives the month it names; the month is in the key, so it never carries over. */
const STAMP_TTL_SECONDS = 40 * 24 * 3600;

const stampKey = (tenantId: number, threshold: UsageThreshold, now: Date): string =>
  `credit-notice:t:${tenantId}:${now.toISOString().slice(0, 7)}:${threshold}`;

/** Share of the monthly allowance the balance no longer covers; null when there is no finite allowance. */
export function creditUsageRatio(balance: number, allowance: number): number | null {
  if (!(allowance > 0)) return null;
  return 1 - balance / allowance;
}

/**
 * After a debit: mail the owners when this month's 80% or 100% is newly crossed. Never throws —
 * the debit is already written, and a notice is best-effort.
 */
export async function noteCreditDebit(
  env: Env,
  db: Db,
  input: { tenantId: number; credits: number; replayed: boolean },
  now: Date = new Date(),
): Promise<void> {
  if (input.replayed || input.credits <= 0) return;
  const { tenantId } = input;
  try {
    if (!(await firstInWindow(env, `credit-notice:check:t:${tenantId}`, CREDIT_NOTICE_CHECK_SECONDS))) return;
    const mailed = async (t: UsageThreshold): Promise<boolean> => (await peekCached<number>(env, stampKey(tenantId, t, now))) != null;
    const [mailed80, mailed100] = await Promise.all([mailed(80), mailed(100)]);
    if (mailed100) return;

    const row = await loadTenantPlanRow(env, tenantId, db);
    const effectivePlan = effectivePlanOf(row, now);
    const seats = await seatsFor(env, db, tenantId, limitsInputOf(row, now));
    const allowance = resolveAiCreditsMonthly({
      effectivePlan, limitsEffectiveFrom: row?.limitsEffectiveFrom ?? null, tenantUsageOverride: row?.tenantUsageOverride ?? null, isSuperadmin: false, seats,
    });
    if (!(allowance > 0)) return; // unlimited, or no monthly allowance to be a share of
    const balance = await creditBalance(db, env, tenantId);
    const ratio = creditUsageRatio(balance, allowance);
    const threshold = ratio === null ? null : usageThresholdDue(ratio, { mailed80, mailed100 });
    if (!threshold) return;

    const appBaseUrl = resolveAppBaseUrl(env);
    const sent = await mailTenantOwners(env, db, tenantId, (email, locale) => sendCreditCapNoticeEmail(
      env,
      email,
      { threshold, remainingCredits: Math.max(0, balance), allowanceCredits: allowance, appBaseUrl },
      locale,
    ), { source: 'application/credits/creditThresholdNotifier.ts', operation: 'noteCreditDebit.mail' });
    if (sent === 0) return;
    // Crossing 100% stamps both: the month's 100% notice supersedes its 80% one.
    const stamped: UsageThreshold[] = threshold === 100 ? [80, 100] : [80];
    await Promise.all(stamped.map((t) => setCached(env, stampKey(tenantId, t, now), now.getTime(), {
      kvTtlSeconds: STAMP_TTL_SECONDS, l1TtlMs: STAMP_TTL_SECONDS * 1000,
    })));
  } catch (error) {
    reportCaughtError(error, { source: 'application/credits/creditThresholdNotifier.ts', operation: 'noteCreditDebit', context: { tenantId } });
  }
}
