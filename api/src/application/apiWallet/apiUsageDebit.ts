/**
 * THE API USAGE-ROW DEBIT — the glue between a written `llm_usage_log` row and the `api_usd`
 * wallet, the API twin of `credits/usageCreditDebit.ts`.
 *
 * `debitUsageRow` hands every row that carries an {@link ApiCallRecord} to {@link debitApiUsageRow}
 * straight after the insert. The price is `priceApiCall` (-> `chargeFor`, surface `api`); this
 * module resolves who is being charged and guarantees the one failure policy: the row is already
 * written, so a debit failure is REPORTED, never thrown (a retried write would find the row and
 * skip the debit for good — the billing reconciliation lists a row with no debit).
 *
 * SAME-TRANSACTION, STATED. The usage row lives in the operational database and the ledger in the
 * primary one, so the two cannot commit in one transaction in production. What makes the pair safe
 * is the idempotent settle keyed by the usage row id (`apiUsageDebitKey`): the debit is written
 * straight after the row, a replay writes nothing, and a row with no debit is exactly what
 * `billing-reconcile` flags.
 */
import type { PlanTier } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import type { LlmUsage } from '../llm/proxyTypes';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { effectivePlanOf, loadTenantPlanRow } from '../tenant/tenantPlanSnapshot';
import { addKeySpentCents } from './apiCounters';
import { priceApiCall, type ApiCallRecord } from './apiCallPricing';
import { releaseApiHold, settleApiUsage } from './apiLedger';
import { scheduleAfterApiSettle } from '../billing/apiWallet/apiWalletEvents';

/** The facts of a written usage row the API debit reads. */
export interface ApiUsageDebitRow {
  tenantId: number;
  model: string;
  usage: LlmUsage;
  byo?: boolean | null;
  apiCall: ApiCallRecord;
  /** Served on a free vendor tier (Auto's free route): tokens cost nothing. */
  creditRoute?: { freeRoute: boolean; unmetered: boolean } | null;
}

/**
 * Settle the `api_usd` lines of one written usage row. Idempotent on the row id. Never throws:
 * a failure is reported under `apiUsageDebit`. A failed call gives its hold back and charges
 * nothing; a caller error pays the request fee only (decided by `outcome` in `priceApiCall`).
 */
export async function debitApiUsageRow(
  db: Db,
  env: Env,
  usageRowId: string | number,
  row: ApiUsageDebitRow,
  costUsdMillicents: number,
): Promise<void> {
  const call = row.apiCall;
  try {
    const planRow = await loadTenantPlanRow(env, row.tenantId, db);
    const plan: PlanTier = effectivePlanOf(planRow);
    const priced = await priceApiCall(env, {
      plan,
      model: row.model,
      usage: row.usage,
      byoFunded: row.byo === true,
      freeRoute: row.creditRoute?.freeRoute === true,
      costUsdMillicents,
      call,
    });
    if (priced.lines.length === 0) {
      if (call.holdId) await releaseApiHold(db, env, row.tenantId, call.holdId);
      return;
    }
    const settled = await settleApiUsage(db, env, {
      tenantId: row.tenantId, usageRowId, holdId: call.holdId, lines: priced.lines,
      metadata: {
        model: row.model, vendorCostMillicents: costUsdMillicents,
        ...(priced.router ? {
          baselineModel: priced.router.baselineModel,
          baselineCostMillicents: priced.router.baselineCostMillicents,
          savedMillicents: priced.router.savedMillicents,
        } : {}),
      },
    });
    // A replay wrote nothing, so it must not count the key's spend twice.
    if (!settled.replayed) await addKeySpentCents(env, call.keyId, priced.cents);
    if (!settled.replayed) await scheduleAfterApiSettle(env, row.tenantId, { db }); // P7-B: statement hook + auto-reload + balance view
  } catch (error) { /* the row is written; a failed debit is for reconciliation, never a failed request */
    reportCaughtError(error, {
      source: 'application/apiWallet/apiUsageDebit.ts',
      operation: 'apiUsageDebit',
      context: { tenantId: row.tenantId, usageRowId },
    });
  }
}
