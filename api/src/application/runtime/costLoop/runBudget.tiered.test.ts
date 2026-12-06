/**
 * The run budget prices a turn with THE router lookup (`priceForUsage`), so a long-context
 * turn counts at the above-boundary rate (COM-G031), and a swallowed read is reported (G16).
 */
import { describe, expect, it, vi } from 'vitest';
import { priceBookFromPrices } from '@builderforce/model-catalog';

const h = vi.hoisted(() => ({
  book: undefined as unknown as () => Promise<unknown>,
  reported: [] as Array<{ operation: string }>,
}));
vi.mock('../../llm/catalogView', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../llm/catalogView')>()),
  loadPriceBook: () => h.book(),
}));
vi.mock('../../observability/caughtErrorReporter', () => ({
  reportCaughtError: (_e: unknown, ctx: { operation: string }) => { h.reported.push(ctx); },
}));

import { readRunTokenCap, turnSpend } from './runBudget';
import { computeCostMillicents } from '../../llm/usageLedger';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';

const env = {} as Env;
const usageOf = (promptTokens: number) => ({ promptTokens, completionTokens: 1_000, totalTokens: promptTokens + 1_000 });

describe('regression: the run budget records the TIERED price (COM-G031)', () => {
  it('a long-context turn is spent at the above-boundary rate, not the flat one', async () => {
    h.book = async () => priceBookFromPrices([['google/gemini-2.5-pro', { input: 1.25 / 1e6, output: 10 / 1e6 }]]);
    const spend = await turnSpend(env, { usage: usageOf(300_000), resolvedModel: 'google/gemini-2.5-pro', byoFunded: false });
    const tiered = computeCostMillicents({ prompt: 2.5 / 1e6, completion: 15 / 1e6 }, usageOf(300_000));
    const flat = computeCostMillicents({ prompt: 1.25 / 1e6, completion: 10 / 1e6 }, usageOf(300_000));
    expect(spend.spentMillicents).toBe(tiered);
    expect(tiered).toBeGreaterThan(flat);
  });

  it('a BYO-funded turn costs nothing but its tokens still count', async () => {
    const spend = await turnSpend(env, { usage: usageOf(1_000), resolvedModel: 'x/y', byoFunded: true });
    expect(spend).toEqual({ spentMillicents: 0, tokensUsed: 2_000 });
  });
});

describe('regression: readRunTokenCap reports a failed read instead of swallowing it (G16)', () => {
  it('reports and falls back to the plan default', async () => {
    h.reported.length = 0;
    const db = { select: () => { throw new Error('db down'); } } as unknown as Db;
    const cap = await readRunTokenCap(db, 1, 1, 'free');
    expect(typeof cap).toBe('number');
    expect(h.reported.some((r) => r.operation === 'readRunTokenCap')).toBe(true);
  });
});
