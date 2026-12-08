/**
 * THE USAGE-ROW DEBIT — the glue between a written `llm_usage_log` row and the AI-credit
 * ledger, and the pure read of what that debit will be (`creditsCharged`).
 *
 * `writeUsageRow` calls {@link debitUsageRow} straight after the insert, for every row that
 * is not a synced device import. The charge itself is `chargeFor` (via `debitForUsage`); this
 * module only resolves who is being charged (plan, unmetered, own-machine) and guarantees the
 * one failure policy: the row is already written, so a debit failure is REPORTED, never
 * thrown (a retried write would find the row and skip the debit for good — the billing
 * reconciliation lists a row with no debit).
 */
import { computeCostMillicents, type PlanTier, type UsageSurface } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { hasUnlimitedUsageOverride } from '../../domain/tenant/limitResolver';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { effectivePlanOf, loadTenantPlanRow } from '../tenant/tenantPlanSnapshot';
import { pricingOfCall } from '../llm/callPricing';
import { chargeFor, creditsOf } from '../pricing/chargeFor';
import { debitForUsage, releaseCreditHold } from './creditLedger';
import { noteCreditDebit } from './creditThresholdNotifier';
import type { LlmUsage } from '../llm/proxyTypes';
import type { ApiCallRecord } from '../apiWallet/apiCallPricing';
import { debitApiUsageRow } from '../apiWallet/apiUsageDebit';

/** How the gateway routed and metered a call — what the row alone cannot say. */
export interface UsageCreditRoute {
  /** Served by Auto (free vendor tiers only): charged nothing whatever the recorded cost. */
  freeRoute: boolean;
  /** A usage-limits-exempt / unlimited-usage caller: outside the wallet. */
  unmetered: boolean;
}

/** The facts of a written usage row the debit reads. */
export interface UsageDebitRow {
  tenantId: number;
  byo?: boolean | null;
  surface?: UsageSurface | null;
  /** The hold the gateway placed before the call, when it was a paid one. */
  creditHoldId?: string | null;
  creditRoute?: UsageCreditRoute | null;
  /** Set on a `bfk_*` API-key call: the row is charged to the `api_usd` wallet, not to credits. */
  apiCall?: ApiCallRecord | null;
  /** The row's model and usage, which the API debit prices (a router call's baseline needs the tokens). */
  model?: string;
  usage?: LlmUsage;
}

/** The id of the row an insert wrote: the first `{ id }` of its result, or null when it gave none. */
export function insertedRowId(result: unknown): string | number | null {
  const id = Array.isArray(result) ? (result[0] as { id?: unknown } | undefined)?.id : undefined;
  return typeof id === 'number' || typeof id === 'string' ? id : null;
}

/** On-prem and VSIX calls run on the user's own machine: outside the platform fee. */
export const isOwnMachineSurface = (surface: UsageSurface | null | undefined): boolean =>
  surface === 'on_prem' || surface === 'vsix';

/** A tenant outside the wallet: an unlimited-usage override, or one with a usage-limits-exempt member (by default, a superadmin). */
export async function tenantIsUnmetered(db: Db, env: Env, tenantId: number, override: number | null): Promise<boolean> {
  if (hasUnlimitedUsageOverride({ tenantUsageOverride: override })) return true;
  // Loaded on demand: the token gate imports the usage ledger, which calls this module.
  const { tenantHasLimitsExemptMember } = await import('../llm/tenantTokenAvailability');
  return tenantHasLimitsExemptMember(db, tenantId, env);
}

/**
 * Settle the credits for one written usage row. Idempotent on the row id. Never throws:
 * a failure is reported under `usageCreditDebit`. An unmetered tenant is not debited and
 * gives its hold back; a row that costs nothing (no cost, not BYO, no hold) is skipped
 * before any plan read.
 */
export async function debitUsageRow(
  db: Db,
  env: Env,
  usageRowId: string | number,
  row: UsageDebitRow,
  costUsdMillicents: number,
): Promise<void> {
  // An API-key call is a different wallet with a different price card: one door, two ledgers.
  if (row.apiCall && row.model !== undefined && row.usage) {
    await debitApiUsageRow(db, env, usageRowId, {
      tenantId: row.tenantId, model: row.model, usage: row.usage, byo: row.byo ?? false,
      apiCall: row.apiCall, creditRoute: row.creditRoute ?? null,
    }, costUsdMillicents);
    return;
  }
  const byo = row.byo === true;
  const holdId = row.creditHoldId ?? null;
  if (costUsdMillicents <= 0 && !byo && !holdId) return;
  try {
    const planRow = await loadTenantPlanRow(env, row.tenantId, db);
    const plan: PlanTier = effectivePlanOf(planRow);
    const unmetered = row.creditRoute?.unmetered === true
      || await tenantIsUnmetered(db, env, row.tenantId, planRow?.tenantUsageOverride ?? null);
    if (unmetered) {
      if (holdId) await releaseCreditHold(db, env, row.tenantId, holdId);
      return;
    }
    const debit = await debitForUsage(db, env, {
      usageRowId,
      tenantId: row.tenantId,
      plan,
      costUsdMillicents,
      byo,
      ownMachine: isOwnMachineSurface(row.surface),
      freeRoute: row.creditRoute?.freeRoute === true,
      holdId,
    });
    // The 80% / 100% owner emails (§2.1); throttled and never throws, so the debit path stays cheap.
    await noteCreditDebit(env, db, { tenantId: row.tenantId, credits: debit.credits, replayed: debit.replayed });
  } catch (error) { /* the row is written; a failed debit is for reconciliation, never a failed request */
    reportCaughtError(error, {
      source: 'application/credits/usageCreditDebit.ts',
      operation: 'usageCreditDebit',
      context: { tenantId: row.tenantId, usageRowId },
    });
  }
}

/** What a model call settles for, in credits — the SAME pure rule the debit applies. */
export function creditsChargedFor(input: {
  plan: PlanTier;
  vendorCostMillicents: number;
  byoFunded: boolean;
  freeRoute: boolean;
  ownMachine: boolean;
}): number {
  return creditsOf(chargeFor({
    kind: 'model',
    surface: 'app',
    vendorCostMillicents: input.vendorCostMillicents,
    byoFunded: input.byoFunded,
    freeRoute: input.freeRoute,
    ownMachine: input.ownMachine,
  }, { plan: input.plan }));
}

/**
 * The credits a just-answered call will be debited, for the response (`creditsCharged`):
 * the call is priced from its own usage exactly as the ledger prices the row, then run
 * through {@link creditsChargedFor}. An unmetered caller is charged 0.
 */
export async function settledCreditsOf(
  env: Env,
  call: {
    plan: PlanTier;
    model: string;
    usage: { promptTokens: number; completionTokens: number; totalTokens: number; cacheReadTokens?: number; cacheCreationTokens?: number };
    byoFunded: boolean;
    surface: UsageSurface;
    route: UsageCreditRoute;
  },
): Promise<number> {
  if (call.route.unmetered) return 0;
  const pricing = call.byoFunded ? undefined : await pricingOfCall(env, call.model, call.usage, 'settledCreditsOf.pricing');
  return creditsChargedFor({
    plan: call.plan,
    vendorCostMillicents: call.byoFunded ? 0 : computeCostMillicents(pricing, call.usage),
    byoFunded: call.byoFunded,
    freeRoute: call.route.freeRoute,
    ownMachine: isOwnMachineSurface(call.surface),
  });
}
