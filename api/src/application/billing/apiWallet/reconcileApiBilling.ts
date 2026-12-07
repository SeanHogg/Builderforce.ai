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
 * Each vendor export in the reconcile-source seam (`vendorSpendSources.ts`: OpenRouter, Anthropic,
 * OpenAI) whose admin key is set is compared against the recorded cost it covers too; a source with no
 * key is named as skipped, and one that cannot be read as unavailable.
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
import { MILLICENTS_PER_CENT } from '@builderforce/spend-contract';
import { passThroughMillicents } from '../../pricing/apiPriceCard';
import { readVendorSpend, type VendorSpendRead } from './vendorSpendSources';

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

/** Drift of `actual` from `expected` in percent, one decimal; any spend against nothing expected is 100%. */
const driftPctOf = (actual: number, expected: number): number =>
  expected === 0 ? (actual === 0 ? 0 : 100) : Math.round((Math.abs(actual - expected) / expected) * 1000) / 10;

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
    const driftPct = driftPctOf(total.ledgerCents, total.expectedCents);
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
  /** One line per reconcile source: its spend vs the recorded cost it covers, or why it was not compared. */
  vendorExports: VendorExportLine[];
}

export type VendorExportLine =
  | { source: string; status: 'skipped'; keyEnv: string }
  | { source: string; status: 'unavailable' }
  | { source: string; status: 'compared'; vendorCents: number; recordedCents: number; driftPct: number; flagged: boolean };

/** Compare each vendor read with the recorded cost of the rows it covers (every row, or its providers'). PURE. */
export function compareVendorExports(
  reads: readonly VendorSpendRead[],
  recorded: { totalCents: number; byProvider: ReadonlyMap<string, number> },
): VendorExportLine[] {
  return reads.map((read): VendorExportLine => {
    if (read.status !== 'read') return read;
    const recordedCents = read.providers === null
      ? recorded.totalCents
      : read.providers.reduce((sum, provider) => sum + (recorded.byProvider.get(provider) ?? 0), 0);
    const vendorCents = centsUp(read.vendorMillicents);
    const driftPct = driftPctOf(vendorCents, recordedCents);
    return { source: read.source, status: 'compared', vendorCents, recordedCents, driftPct, flagged: driftPct > DRIFT_THRESHOLD_PCT };
  });
}

const describeExport = (line: VendorExportLine): string => {
  if (line.status === 'skipped') return `${line.source} export skipped (${line.keyEnv} unset)`;
  if (line.status === 'unavailable') return `${line.source} export unavailable`;
  return `${line.source} export ${line.flagged ? 'DRIFT' : 'agrees'} (${line.driftPct}%)`;
};

/** One line for the operation's summary. */
export function describeReconciliation(report: ReconcileReport): string {
  const flagged = report.providers.filter((provider) => provider.flagged);
  const parts = [
    `${report.from.slice(0, 10)}..${report.to.slice(0, 10)}: ${report.rows} API rows`,
    flagged.length === 0
      ? 'no provider drift above 2%'
      : `drift above 2%: ${flagged.map((provider) => `${provider.provider} ${provider.driftPct}%`).join(', ')}`,
    `${report.unbilledRowIds.length} rows with no debit${report.unbilledRowIds.length > 0 ? ` (ids ${report.unbilledRowIds.slice(0, 10).join(',')}${report.unbilledRowIds.length > 10 ? ',…' : ''})` : ''}`,
    ...(report.vendorExports.length > 0 ? report.vendorExports.map(describeExport) : ['vendor export unavailable']),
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
  const vendorExports = compareVendorExports(await readVendorSpend(env, period), {
    totalCents: recordedCents,
    byProvider: new Map(result.providers.map((provider) => [provider.provider, provider.billedCents])),
  });
  return { ...result, from: period.from.toISOString(), to: period.to.toISOString(), rows: bounded.length, truncated, vendorExports };
}
