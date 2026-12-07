/**
 * The 80% / 100% storage-allowance emails to a workspace's owners.
 *
 * ONE decision, one send: {@link storageThresholdDue} says which threshold (if any) is owed for
 * a measurement given what was already mailed THIS UTC MONTH, and {@link notifyStorageThreshold}
 * sends it to the owners (the shared `notifications/ownerThresholdNotice` policy, which the AI
 * credit notice uses too) and stamps `tenant_storage_usage.notified_*_at` so the next
 * measurement in the month stays quiet.
 *
 * Crossing 100% stamps BOTH columns: a workspace that is full this month has already been told,
 * and dropping back to 90% after a cleanup must not send the 80% mail the month's 100% one
 * superseded.
 */
import type { Env } from '../../env';
import { resolveAppBaseUrl } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { sendStorageCapNoticeEmail } from '../../infrastructure/email/EmailService';
import { mailTenantOwners, usageThresholdDue } from '../notifications/ownerThresholdNotice';
import {
  markStorageThresholdNotified,
  sameUtcMonth,
  type StorageThreshold,
  type TenantStorageUsage,
} from './tenantStorageUsageRepository';

/**
 * The threshold to mail for a tenant at `ratio` of its cap, or null when none is owed.
 * `prior` is the notify state carried on the new measurement (already month-scoped).
 */
export function storageThresholdDue(
  ratio: number,
  prior: Pick<TenantStorageUsage, 'notified80At' | 'notified100At'> | undefined,
  now: Date = new Date(),
): StorageThreshold | null {
  return usageThresholdDue(ratio, {
    mailed80: sameUtcMonth(prior?.notified80At ?? null, now),
    mailed100: sameUtcMonth(prior?.notified100At ?? null, now),
  });
}

/**
 * Mail the tenant's owners about `threshold` and stamp the newest measurement. Returns the
 * number of owners mailed. A tenant with no reachable owner is NOT stamped, so the next run
 * tries again once an owner exists. One undeliverable address never suppresses the others.
 */
export async function notifyStorageThreshold(
  env: Env,
  db: Db,
  input: { tenantId: number; threshold: StorageThreshold; usedBytes: number; capBytes: number },
  now: Date = new Date(),
): Promise<number> {
  const appBaseUrl = resolveAppBaseUrl(env);
  const mailed = await mailTenantOwners(env, db, input.tenantId, (email, locale) => sendStorageCapNoticeEmail(
    env,
    email,
    { threshold: input.threshold, usedBytes: input.usedBytes, capBytes: input.capBytes, appBaseUrl },
    locale,
  ), { source: 'application/storage/storageCapNotifier.ts', operation: 'notifyStorageThreshold' });
  if (mailed === 0) return 0;
  if (input.threshold === 100) await markStorageThresholdNotified(env, db, input.tenantId, 80, now);
  await markStorageThresholdNotified(env, db, input.tenantId, input.threshold, now);
  return mailed;
}
