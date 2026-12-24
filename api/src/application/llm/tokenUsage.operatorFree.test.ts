import { describe, expect, it } from 'vitest';
import { PgDialect } from 'drizzle-orm/pg-core';
import type { SQL } from 'drizzle-orm';
import { isOperatorFreeRow, sumTenantTextTokens, textTokenWeightOf, type UsageRowContribution } from './tokenUsage';
import type { Db } from '../../infrastructure/database/connection';

const row = (over: Partial<UsageRowContribution> = {}): UsageRowContribution => ({
  llmProduct: 'builderforceLLM', totalTokens: 60_000, cacheReadTokens: 0, cacheCreationTokens: 0,
  byo: false, surface: 'web', ...over,
});

/** A Free-plan Brain turn on a FREE-tier pool model: ~55k prompt + an 8k reply, priced at a known 0. */
const freePoolTurn = row({ costUsdMillicents: 0, costSource: 'estimated' });

describe('the daily token cap counts operator spend only', () => {
  it('regression: free-pool tokens do not use up the Free daily token cap', () => {
    expect(isOperatorFreeRow(freePoolTurn)).toBe(true);
    expect(textTokenWeightOf(freePoolTurn)).toBe(0);
    // Even far past the Free plan's 10,000/day — a $0 turn never blocks the next one.
    expect(textTokenWeightOf({ ...freePoolTurn, totalTokens: 1_000_000 })).toBe(0);
    // A zero the vendor billed is as known as an estimated one.
    expect(textTokenWeightOf(row({ costUsdMillicents: 0, costSource: 'billed' }))).toBe(0);
  });

  it('regression: operator-paid tokens still count', () => {
    expect(textTokenWeightOf(row({ costUsdMillicents: 42, costSource: 'estimated' }))).toBe(60_000);
    // The funded paid-overflow / premium paths count even when the recorded cost is 0.
    expect(textTokenWeightOf(row({ costUsdMillicents: 0, costSource: 'estimated', paidOverflow: true }))).toBe(60_000);
    expect(textTokenWeightOf(row({ costUsdMillicents: 0, costSource: 'estimated', premium: true }))).toBe(60_000);
  });

  it('an unknown cost counts — a 0 that is "unpriced" or unrecorded is not proof of free', () => {
    expect(textTokenWeightOf(row({ costUsdMillicents: 0, costSource: 'unpriced' }))).toBe(60_000);
    expect(textTokenWeightOf(row({ costUsdMillicents: 0, costSource: null }))).toBe(60_000);
    expect(textTokenWeightOf(row())).toBe(60_000);
  });

  it('a BYO row is decided by the BYO rule, not this one (cloud BYO still counts)', () => {
    expect(isOperatorFreeRow(row({ byo: true, costUsdMillicents: 0, costSource: 'estimated' }))).toBe(false);
    expect(textTokenWeightOf(row({ byo: true, surface: 'cloud', costUsdMillicents: 0 }))).toBe(60_000);
  });
});

/** The window sum's WHERE clause, rendered as Postgres SQL (one-space normalised). */
async function renderedWhere(): Promise<string> {
  let where: SQL | undefined;
  const chain = {
    from: () => chain,
    where: (predicate: SQL) => { where = predicate; return Promise.resolve([{ used: 0 }]); },
  };
  await sumTenantTextTokens({ select: () => chain } as unknown as Db, 1, new Date(0));
  return new PgDialect().sqlToQuery(where!).sql.replace(/\s+/g, ' ');
}

describe('the SQL operator-free predicate (notOperatorFreeRow) mirrors isOperatorFreeRow', () => {
  it('regression: the window sum excludes platform-funded rows with a KNOWN zero cost off the paid paths', async () => {
    const sql = await renderedWhere();
    expect(sql).toMatch(/NOT \( NOT "llm_usage_log"\."byo" AND "llm_usage_log"\."cost_usd_millicents" = 0 AND COALESCE\("llm_usage_log"\."cost_source" IN \('estimated', 'billed'\), false\) AND NOT "llm_usage_log"\."paid_overflow" AND NOT "llm_usage_log"\."premium" \)/);
  });

  it('a NULL cost_source cannot drop a row: the IN is COALESCEd to false (three-valued logic)', async () => {
    expect(await renderedWhere()).toContain('COALESCE("llm_usage_log"."cost_source" IN (\'estimated\', \'billed\'), false)');
  });
});
