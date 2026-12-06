/**
 * The 80% / 100% storage-allowance emails to a workspace's owners.
 *
 * ONE decision, one send: {@link storageThresholdDue} says which threshold (if any) is owed for
 * a measurement given what was already mailed THIS UTC MONTH, and {@link notifyStorageThreshold}
 * sends it through the shared transactional seam (`sendTransactionalEmail`, so the recipient's
 * locale resolves the usual way) and stamps `tenant_storage_usage.notified_*_at` so the next
 * measurement in the month stays quiet. Recipients come from `listTenantRecipients` (owners).
 *
 * Crossing 100% stamps BOTH columns: a workspace that is full this month has already been told,
 * and dropping back to 90% after a cleanup must not send the 80% mail the month's 100% one
 * superseded.
 */
import type { Env } from '../../env';
import { resolveAppBaseUrl } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { sendStorageCapNoticeEmail } from '../../infrastructure/email/EmailService';
import { sendTransactionalEmail } from '../email/sendEmail';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { listTenantRecipients } from '../tenant/tenantRecipients';
import {
  markStorageThresholdNotified,
  sameUtcMonth,
  type StorageThreshold,
  type TenantStorageUsage,
} from './tenantStorageUsageRepository';

const OWNER_ROLES = ['owner'] as const;

/**
 * The threshold to mail for a tenant at `ratio` of its cap, or null when none is owed.
 * `prior` is the notify state carried on the new measurement (already month-scoped).
 */
export function storageThresholdDue(
  ratio: number,
  prior: Pick<TenantStorageUsage, 'notified80At' | 'notified100At'> | undefined,
  now: Date = new Date(),
): StorageThreshold | null {
  const mailed100 = sameUtcMonth(prior?.notified100At ?? null, now);
  const mailed80 = sameUtcMonth(prior?.notified80At ?? null, now);
  if (ratio >= 1) return mailed100 ? null : 100;
  if (ratio >= 0.8) return mailed80 || mailed100 ? null : 80;
  return null;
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
  const recipients = await listTenantRecipients(db, input.tenantId, OWNER_ROLES);
  if (recipients.length === 0) return 0;
  const appBaseUrl = resolveAppBaseUrl(env);
  let mailed = 0;
  await Promise.all(recipients.map(async ({ email }) => {
    try {
      await sendTransactionalEmail(env, db, email, ({ locale }) => sendStorageCapNoticeEmail(
        env,
        email,
        { threshold: input.threshold, usedBytes: input.usedBytes, capBytes: input.capBytes, appBaseUrl },
        locale,
      ));
      mailed++;
    } catch (error) {
      reportCaughtError(error, { source: 'application/storage/storageCapNotifier.ts', operation: 'notifyStorageThreshold', context: { tenantId: input.tenantId } });
    }
  }));
  if (mailed === 0) return 0;
  if (input.threshold === 100) await markStorageThresholdNotified(env, db, input.tenantId, 80, now);
  await markStorageThresholdNotified(env, db, input.tenantId, input.threshold, now);
  return mailed;
}
