/**
 * BILLING RECONCILIATION — does the ledger agree with what the vendors billed us?
 * (the manual `billing-reconcile` operation; zero-cost-platform §8.5 part 5).
 *
 * For one period, per provider (the model id's vendor prefix):
 *   - what the vendors billed: the usage rows' recorded billed cost, passed through at the price card's
 *     pass-through rule — the tokens debit each row SHOULD have produced;
 *   - what the ledger actually took as `tokens` debits for those rows;
 *   - the drift between them, flagged above {@link DRIFT_THRESHOLD_PCT}.
 * Plus the class this closes: usage rows on the API with no debit at all ("recorded but never billed").
 * Where an OpenRouter management key exists, the vendor's own spend export is compared against the
 * recorded total too; without it the report says "vendor export unavailable" and rests on the recorded
 * billed cost alone.
 *
 * {@link reconcileUsage} is pure; {@link reconcileApiBilling} gathers the period (bounded) and calls it.
 * A BYO call owes no token debit and is never expected to have one; every other API call owes at least
 * the request fee, so a platform-funded row with no debit line is flagged.
 */
import { eq, gte, isNotNull, like, lt, and } from 'drizzle-orm';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { ledgerEntries, llmUsageLog } from '../../../infrastructure/database/schema';
import { acrossTenants } from '../../../infrastructure/database/tenantScope';
import { API_USD } from '../../kernel/denominations';
import { resolveUsageDatabase } from '../../llm/usageLedger';
import { MILLICENTS_PER_CENT, passThroughMillicents } from '../../pricing/apiPriceCard';
import { fetchOpenRouterSpendMillicents } from './openRouterSpend';

export const DRIFT_THRESHOLD_PCT = 2;
/** Most usage rows one run reads; a bigger period is reported as truncated, never silently cut. */
export const MAX_RECONCILE_ROWS = 50_000;
const DEBIT_SLACK_MS = 24 * 3_600_000;

export interface ReconcileUsageRow {
  id: number;
  model: string;
  costUsdMillicents: number;
  byo: boolean;
}

/** One ledger `spend` line, tied to the usage row that caused it. */
export interface ReconcileDebit {
  usageRowId: number;
  reason: string | null;
  cents: number;
}

export interface ProviderReconciliation {
  provider: string;
  /** What the vendors billed for the provider's rows, in cents (recorded cost). */
  billedCents: number;
  /** The `tokens` debit the price card says those rows owe, in cents. */
  expectedCents: number;
  /** The `tokens` debits the ledger holds for them, in cents. */
  ledgerCents: number;
  driftPct: number;
  flagged: boolean;
}

export interface ReconcileResult {
  providers: ProviderReconciliation[];
  /** Usage row ids with no debit line at all. */
  unbilledRowIds: number[];
}

export const providerOf = (model: string): string => model.split('/')[0]?.trim() || 'unknown';

/** Round-up of a price in millicents to whole cents — the wallet's one rounding rule. */
const centsUp = (millicents: number): number => Math.ceil(millicents / MILLICENTS_PER_CENT);

export function reconcileUsage(rows: readonly ReconcileUsageRow[], debits: readonly ReconcileDebit[]): ReconcileResult {
  const debitsByRow = new Map<number, ReconcileDebit[]>();
  for (const debit of debits) debitsByRow.set(debit.usageRowId, [...(debitsByRow.get(debit.usageRowId) ?? []), debit]);

  const totals = new Map<string, { billedMillicents: number; expectedCents: number; ledgerCents: number }>();
  const unbilledRowIds: number[] = [];
  for (const row of rows) {
    const lines = debitsByRow.get(row.id) ?? [];
    if (!row.byo && lines.length === 0) unbilledRowIds.push(row.id);
    const provider = providerOf(row.model);
    const total = totals.get(provider) ?? { billedMillicents: 0, expectedCents: 0, ledgerCents: 0 };
    if (!row.byo && row.costUsdMillicents > 0) {
      total.billedMillicents += row.costUsdMillicents;
      total.expectedCents += centsUp(passThroughMillicents(row.costUsdMillicents));
    }
    total.ledgerCents += lines.filter((line) => (line.reason ?? 'tokens') === 'tokens').reduce((sum, line) => sum + line.cents, 0);
    totals.set(provider, total);
  }

  const providers = [...totals.entries()].map(([provider, total]): ProviderReconciliation => {
    const driftPct = total.expectedCents === 0
      ? (total.ledgerCents === 0 ? 0 : 100)
      : Math.round((Math.abs(total.ledgerCents - total.expectedCents) / total.expectedCents) * 1000) / 10;
    return {
      provider,
      billedCents: centsUp(total.billedMillicents),
      expectedCents: total.expectedCents,
      ledgerCents: total.ledgerCents,
      driftPct,
      flagged: driftPct > DRIFT_THRESHOLD_PCT,
    };
  }).sort((a, b) => a.provider.localeCompare(b.provider));
  return { providers, unbilledRowIds };
}

export interface ReconcileReport extends ReconcileResult {
  from: string;
  to: string;
  rows: number;
  truncated: boolean;
  /** The vendor's own spend for the period vs the recorded total, or null: "vendor export unavailable". */
  vendorExport: { vendorCents: number; recordedCents: number; driftPct: number; flagged: boolean } | null;
}

/** One line for the operation's summary. */
export function describeReconciliation(report: ReconcileReport): string {
  const flagged = report.providers.filter((provider) => provider.flagged);
  const parts = [
    `${report.from.slice(0, 10)}..${report.to.slice(0, 10)}: ${report.rows} API rows`,
    flagged.length === 0
      ? 'no provider drift above 2%'
      : `drift above 2%: ${flagged.map((provider) => `${provider.provider} ${provider.driftPct}%`).join(', ')}`,
    `${report.unbilledRowIds.length} rows with no debit${report.unbilledRowIds.length > 0 ? ` (ids ${report.unbilledRowIds.slice(0, 10).join(',')}${report.unbilledRowIds.length > 10 ? ',…' : ''})` : ''}`,
    report.vendorExport
      ? `vendor export ${report.vendorExport.flagged ? 'DRIFT' : 'agrees'} (${report.vendorExport.driftPct}%)`
      : 'vendor export unavailable',
  ];
  if (report.truncated) parts.push(`truncated at ${MAX_RECONCILE_ROWS} rows`);
  return parts.join('; ');
}

const idOfReference = (reference: string | null): number | null => {
  const match = /^api-usage:(\d+):\d+$/.exec(reference ?? '');
  return match ? Number(match[1]) : null;
};

export async function reconcileApiBilling(env: Env, db: Db, period: { from: Date; to: Date }): Promise<ReconcileReport> {
  const usageDb = resolveUsageDatabase(env, db);
  const rows = await usageDb
    .select({ id: llmUsageLog.id, model: llmUsageLog.model, costUsdMillicents: llmUsageLog.costUsdMillicents, byo: llmUsageLog.byo })
    .from(llmUsageLog)
    .where(and(isNotNull(llmUsageLog.tenantApiKeyId), gte(llmUsageLog.createdAt, period.from), lt(llmUsageLog.createdAt, period.to)))
    .limit(MAX_RECONCILE_ROWS + 1);
  const truncated = rows.length > MAX_RECONCILE_ROWS;
  const bounded = truncated ? rows.slice(0, MAX_RECONCILE_ROWS) : rows;

  const entries = await db
    .select({ reference: ledgerEntries.reference, amount: ledgerEntries.amount, metadata: ledgerEntries.metadata })
    .from(ledgerEntries)
    // Cross-tenant by definition: the manual `billing-reconcile` operation (superadmin-gated before this
    // is reached) compares the whole platform's API debits with the vendors' invoices.
    .where(acrossTenants(
      ledgerEntries, 'platform_admin',
      eq(ledgerEntries.denomination, API_USD),
      eq(ledgerEntries.entryKind, 'spend'),
      like(ledgerEntries.reference, 'api-usage:%'),
      gte(ledgerEntries.occurredAt, period.from),
      lt(ledgerEntries.occurredAt, new Date(period.to.getTime() + DEBIT_SLACK_MS)),
    ));
  const debits: ReconcileDebit[] = [];
  for (const entry of entries) {
    const usageRowId = idOfReference(entry.reference);
    if (usageRowId === null) continue;
    debits.push({
      usageRowId,
      reason: (entry.metadata as { reason?: string } | null)?.reason ?? null,
      cents: -Math.round(Number(entry.amount)),
    });
  }

  const result = reconcileUsage(bounded, debits);
  const recordedCents = centsUp(bounded.reduce((sum, row) => sum + (row.byo ? 0 : row.costUsdMillicents), 0));
  const vendorMillicents = await fetchOpenRouterSpendMillicents(env, period);
  let vendorExport: ReconcileReport['vendorExport'] = null;
  if (vendorMillicents !== null) {
    const vendorCents = centsUp(vendorMillicents);
    const driftPct = recordedCents === 0 ? (vendorCents === 0 ? 0 : 100) : Math.round((Math.abs(vendorCents - recordedCents) / recordedCents) * 1000) / 10;
    vendorExport = { vendorCents, recordedCents, driftPct, flagged: driftPct > DRIFT_THRESHOLD_PCT };
  }
  return { ...result, from: period.from.toISOString(), to: period.to.toISOString(), rows: bounded.length, truncated, vendorExport };
}
