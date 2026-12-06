/**
 * WHAT HAPPENS AFTER AN API DEBIT — the ONE function the charge path calls once a settle has landed.
 *
 * {@link afterApiSettle} does the three follow-ups of a debit, so the settle site carries one line and
 * no knowledge of them:
 *
 *   1. drops the tenant's cached balance view (`GET /api/api-balance` answers fresh next read);
 *   2. the lazy statement hook — mails last month's statement on the FIRST debit of a new month. The
 *      "have I looked this month" memory is a read-through cache entry, so the claim insert runs once per
 *      tenant per month, not on every call (there is no cron: this and the Billing open are the triggers);
 *   3. {@link maybeAutoReload} — reloads the wallet when the owner's rule says the balance is now low.
 *
 * It never throws and is meant to be fire-and-forget (`deferPastResponse`): a paid call is never failed
 * by its bookkeeping.
 */
import type { Env } from '../../../env';
import { buildDatabase, type Db } from '../../../infrastructure/database/connection';
import { getOrSetCached } from '../../../infrastructure/cache/readThroughCache';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { deferPastResponse } from '../../shared/requestScope';
import { invalidateApiBalanceView } from './apiFunding';
import { statementMonthOf } from './apiStatement';
import { sendStatementIfDue } from './apiStatementMailer';
import { maybeAutoReload } from './autoReload';

const SOURCE = 'application/billing/apiWallet/apiWalletEvents.ts';
const STATEMENT_CHECK_TTL_SECONDS = 3_600;

export const statementCheckCacheKey = (tenantId: number, month: string): string => `api-usd:statement-checked:${tenantId}:${month}`;

/** The settle site's one-liner: run {@link afterApiSettle} past the response, or await it when there is no invocation to attach to. */
export async function scheduleAfterApiSettle(env: Env, tenantId: number, opts: { db?: Db; now?: Date } = {}): Promise<void> {
  const task = afterApiSettle(env, tenantId, opts);
  if (!deferPastResponse(task)) await task;
}

export async function afterApiSettle(env: Env, tenantId: number, opts: { db?: Db; now?: Date } = {}): Promise<void> {
  const now = opts.now ?? new Date();
  try {
    const db = opts.db ?? buildDatabase(env);
    await invalidateApiBalanceView(env, tenantId);
    await getOrSetCached(
      env,
      statementCheckCacheKey(tenantId, statementMonthOf(now)),
      () => sendStatementIfDue(env, db, tenantId, now),
      { kvTtlSeconds: STATEMENT_CHECK_TTL_SECONDS },
    );
    await maybeAutoReload(env, tenantId, { db, now });
  } catch (error) {
    reportCaughtError(error, { source: SOURCE, operation: 'afterApiSettle', context: { tenantId } });
  }
}
