/**
 * The 80% / 100% allowance notice to a workspace's owners — the policy every plan allowance that
 * mails its owners shares (stored data, AI credits), so "which threshold is owed" and "who is
 * mailed, and how a bad address is handled" are decided once.
 *
 *  - {@link usageThresholdDue}: the threshold owed at `ratio`, given which were already mailed this
 *    month. Once 100% is mailed, 80% is never owed again that month (a cleanup or top-up back to
 *    90% must not send the mail the month's 100% one superseded).
 *  - {@link mailTenantOwners}: send one transactional mail to each owner in their own locale
 *    (`sendTransactionalEmail`); one undeliverable address never suppresses the others.
 *
 * Each allowance keeps its own "mailed this month" stamp (where it lives is the allowance's
 * business) and its own template.
 */
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { EmailLocale } from '../../infrastructure/email/emailLocale';
import { sendTransactionalEmail } from '../email/sendEmail';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { listTenantRecipients } from '../tenant/tenantRecipients';

export type UsageThreshold = 80 | 100;

const OWNER_ROLES = ['owner'] as const;

/** The threshold to mail at `ratio` (used / allowance), or null when none is owed this month. */
export function usageThresholdDue(ratio: number, mailed: { mailed80: boolean; mailed100: boolean }): UsageThreshold | null {
  if (ratio >= 1) return mailed.mailed100 ? null : 100;
  if (ratio >= 0.8) return mailed.mailed80 || mailed.mailed100 ? null : 80;
  return null;
}

/**
 * Mail each of the tenant's owners through `send`. Returns how many were mailed (0 when the
 * tenant has no reachable owner, so the caller does not stamp and tries again later).
 */
export async function mailTenantOwners(
  env: Env,
  db: Db,
  tenantId: number,
  send: (email: string, locale: EmailLocale) => Promise<void>,
  report: { source: string; operation: string },
): Promise<number> {
  const recipients = await listTenantRecipients(db, tenantId, OWNER_ROLES);
  let mailed = 0;
  await Promise.all(recipients.map(async ({ email }) => {
    try {
      await sendTransactionalEmail(env, db, email, ({ locale }) => send(email, locale));
      mailed++;
    } catch (error) {
      reportCaughtError(error, { ...report, context: { tenantId } });
    }
  }));
  return mailed;
}
