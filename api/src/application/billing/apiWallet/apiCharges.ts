/**
 * THE PAGED CHARGE LINES of the API wallet — what the usage page lists: every API call (newest first)
 * with its model, tokens, the vendor's billed cost and the debit lines the ledger holds for it.
 *
 * Bounded and paged by construction: one page of usage rows (`limit` capped), then ONE ledger read for
 * just those rows' debit references (`api-usage:<row id>:<line index>`, the keys the charge path
 * writes — `apiLedger.apiUsageDebitKey`). A row with no debit lines yet (a failed call, or the debit
 * `billing-reconcile` flags) is listed with `lines: []`, which is itself the honest answer.
 * `assembleCharges` is pure.
 */
import { and, count, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { ledgerEntries, llmUsageLog } from '../../../infrastructure/database/schema';
import { apiUsageDebitKey } from '../../apiWallet/apiLedger';
import { API_USD } from '../../kernel/denominations';
import { MILLICENTS_PER_CENT } from '@builderforce/spend-contract';
import { resolveUsageDatabase } from '../../llm/usageLedger';

export const MAX_CHARGES_PAGE_SIZE = 100;
export const DEFAULT_CHARGES_PAGE_SIZE = 25;
/** The most debit lines one call can carry (one per charge reason). */
const MAX_LINES_PER_ROW = 5;

export interface ChargeLineView {
  wallet: 'api_usd';
  reason: string;
  amountCents: number;
}

export interface ApiChargeView {
  id: string;
  createdAt: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  /** The vendor's billed cost in cents; null when only an estimate exists. */
  billedCostCents: number | null;
  lines: ChargeLineView[];
}

export interface ApiChargesPage {
  charges: ApiChargeView[];
  page: number;
  limit: number;
  total: number;
}

export interface ChargeUsageRow {
  id: number;
  createdAt: Date | string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costUsdMillicents: number;
  costSource: string | null;
}

export interface ChargeDebitRow {
  reference: string | null;
  /** Signed ledger amount: a debit is negative. */
  amount: string | number;
  reason: string | null;
}

/** Pure: usage rows plus their ledger debits, as the page's items, debit lines in line order. */
export function assembleCharges(rows: readonly ChargeUsageRow[], debits: readonly ChargeDebitRow[]): ApiChargeView[] {
  const byRow = new Map<string, Array<{ index: number; line: ChargeLineView }>>();
  for (const debit of debits) {
    const match = /^api-usage:(\d+):(\d+)$/.exec(debit.reference ?? '');
    if (!match) continue;
    const list = byRow.get(match[1]!) ?? [];
    list.push({
      index: Number(match[2]),
      line: { wallet: 'api_usd', reason: debit.reason ?? 'tokens', amountCents: -Math.round(Number(debit.amount)) },
    });
    byRow.set(match[1]!, list);
  }
  return rows.map((row) => ({
    id: String(row.id),
    createdAt: new Date(row.createdAt).toISOString(),
    model: row.model,
    promptTokens: row.promptTokens,
    completionTokens: row.completionTokens,
    billedCostCents: row.costSource === 'billed' ? row.costUsdMillicents / MILLICENTS_PER_CENT : null,
    lines: (byRow.get(String(row.id)) ?? []).sort((a, b) => a.index - b.index).map((entry) => entry.line),
  }));
}

export async function loadApiCharges(
  env: Env, db: Db, tenantId: number, input: { page: number; limit: number },
): Promise<ApiChargesPage> {
  const limit = Math.min(Math.max(1, Math.floor(input.limit)), MAX_CHARGES_PAGE_SIZE);
  const page = Math.max(1, Math.floor(input.page));
  const usage = resolveUsageDatabase(env, db);
  const own = and(eq(llmUsageLog.tenantId, tenantId), isNotNull(llmUsageLog.tenantApiKeyId));
  const [rows, [totalRow]] = await Promise.all([
    usage.select({
      id: llmUsageLog.id,
      createdAt: llmUsageLog.createdAt,
      model: llmUsageLog.model,
      promptTokens: llmUsageLog.promptTokens,
      completionTokens: llmUsageLog.completionTokens,
      costUsdMillicents: llmUsageLog.costUsdMillicents,
      costSource: llmUsageLog.costSource,
    }).from(llmUsageLog).where(own).orderBy(desc(llmUsageLog.id)).limit(limit).offset((page - 1) * limit),
    usage.select({ total: count() }).from(llmUsageLog).where(own),
  ]);

  const references = rows.flatMap((row) =>
    Array.from({ length: MAX_LINES_PER_ROW }, (_, index) => `${apiUsageDebitKey(row.id)}:${index}`));
  const debits = references.length === 0 ? [] : await db
    .select({ reference: ledgerEntries.reference, amount: ledgerEntries.amount, metadata: ledgerEntries.metadata })
    .from(ledgerEntries)
    .where(and(
      eq(ledgerEntries.tenantId, tenantId),
      eq(ledgerEntries.denomination, API_USD),
      eq(ledgerEntries.entryKind, 'spend'),
      inArray(ledgerEntries.reference, references),
    ));

  return {
    charges: assembleCharges(rows, debits.map((debit) => ({
      reference: debit.reference,
      amount: debit.amount,
      reason: (debit.metadata as { reason?: string } | null)?.reason ?? null,
    }))),
    page,
    limit,
    total: Number(totalRow?.total ?? 0),
  };
}
