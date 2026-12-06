/**
 * Mailing the monthly API statement — lazily, deduped, no cron.
 *
 * {@link sendStatementIfDue} sends the PREVIOUS (closed) month's statement to the workspace owners, at
 * most once per tenant per month: the claim row (`api_statement_sends`) is inserted BEFORE the send, so
 * two triggers racing (the owner opening Billing and the month's first debit) send one mail between
 * them; a send that reached nobody gives the claim back so the next trigger retries; a month that
 * moved nothing keeps its claim and sends nothing. Triggers: `GET /api/api-balance/statement` (Billing
 * open) and `afterApiSettle` (the first debit of a new month).
 */
import type { Env } from '../../../env';
import { resolveAppBaseUrl } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { sendApiBalanceStatementEmail } from '../../../infrastructure/email/EmailService';
import { sendTransactionalEmail } from '../../email/sendEmail';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { listTenantRecipients } from '../../tenant/tenantRecipients';
import { isEmptyStatement, previousStatementMonth } from './apiStatement';
import { claimStatementSend, loadApiStatement, releaseStatementSend } from './apiStatementRepository';

const SOURCE = 'application/billing/apiWallet/apiStatementMailer.ts';
const OWNER_ROLES = ['owner'] as const;

export type StatementSendOutcome = 'sent' | 'already_claimed' | 'nothing_to_state' | 'no_recipient';

export async function sendStatementIfDue(env: Env, db: Db, tenantId: number, now: Date = new Date()): Promise<StatementSendOutcome> {
  const month = previousStatementMonth(now);
  if (!(await claimStatementSend(db, tenantId, month))) return 'already_claimed';

  const statement = await loadApiStatement(db, tenantId, month);
  if (!statement || isEmptyStatement(statement)) return 'nothing_to_state';

  const recipients = await listTenantRecipients(db, tenantId, OWNER_ROLES);
  const appBaseUrl = resolveAppBaseUrl(env);
  let mailed = 0;
  await Promise.all(recipients.map(async ({ email }) => {
    try {
      await sendTransactionalEmail(env, db, email, ({ locale }) => sendApiBalanceStatementEmail(env, email, {
        month: statement.month,
        openingCents: statement.openingCents,
        topUpsCents: statement.topUpsCents,
        refundsCents: statement.refundsCents,
        debits: statement.debits,
        closingCents: statement.closingCents,
        appBaseUrl,
      }, locale));
      mailed++;
    } catch (error) {
      reportCaughtError(error, { source: SOURCE, operation: 'sendStatementIfDue', context: { tenantId, month } });
    }
  }));
  if (mailed === 0) {
    await releaseStatementSend(db, tenantId, month);
    return 'no_recipient';
  }
  return 'sent';
}
