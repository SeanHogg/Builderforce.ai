/**
 * The use cases behind `/api/api-balance`: what a route calls, so it imports no table.
 *
 *   - the auto-reload settings (read; validate-and-store the owner's rule), without ever exposing the
 *     saved card's processor ids;
 *   - the statement of a month (the current month so far by default), which is ALSO the lazy trigger
 *     of last month's statement email when the owner opens Billing.
 */
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { deferPastResponse } from '../../shared/requestScope';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { StatusError } from '../../../domain/shared/errors';
import { statementMonthOf, type ApiStatement } from './apiStatement';
import { loadApiStatement } from './apiStatementRepository';
import { sendStatementIfDue } from './apiStatementMailer';
import { loadFundingSettings, saveAutoReloadRule, type AutoReloadRule, type FundingSettings } from './apiWalletFundingRepository';
import { validateAutoReloadRule } from './autoReloadPolicy';

const SOURCE = 'application/billing/apiWallet/apiBalanceService.ts';

/** The settings as the owner sees them: the rule, whether a card is saved, and why the platform switched it off. */
export interface AutoReloadView extends AutoReloadRule {
  hasSavedCard: boolean;
  disabledReason: string | null;
}

const viewOf = (settings: FundingSettings): AutoReloadView => ({
  enabled: settings.enabled,
  thresholdCents: settings.thresholdCents,
  reloadCents: settings.reloadCents,
  monthlyCeilingCents: settings.monthlyCeilingCents,
  hasSavedCard: settings.hasSavedCard,
  disabledReason: settings.disabledReason,
});

export async function getAutoReloadView(db: Db, tenantId: number): Promise<AutoReloadView> {
  return viewOf(await loadFundingSettings(db, tenantId));
}

/** Validate and store the owner's rule (throws `AutoReloadRuleError`, a 400). */
export async function updateAutoReloadRule(db: Db, tenantId: number, input: AutoReloadRule): Promise<AutoReloadView> {
  await saveAutoReloadRule(db, tenantId, validateAutoReloadRule(input));
  return getAutoReloadView(db, tenantId);
}

/**
 * The statement of `month` (`YYYY-MM`, default the current UTC month so far). Opening Billing also
 * sends last month's statement email if it was not sent yet — after the response, never blocking it.
 */
export async function getApiStatement(env: Env, db: Db, tenantId: number, month: string | undefined, now: Date = new Date()): Promise<ApiStatement> {
  const mail = sendStatementIfDue(env, db, tenantId, now).catch((error) => {
    reportCaughtError(error, { source: SOURCE, operation: 'sendStatementIfDue', context: { tenantId } });
  });
  if (!deferPastResponse(mail)) await mail;
  const statement = await loadApiStatement(db, tenantId, month ?? statementMonthOf(now));
  if (!statement) throw new StatusError('month must be YYYY-MM', 400);
  return statement;
}
