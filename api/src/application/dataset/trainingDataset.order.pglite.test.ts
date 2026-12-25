/**
 * WHICH runs a bounded SFT export keeps, against real Postgres (PGlite) over the operational DDL (0001, 0013, 0042): the
 * same ledger answers the same rows however it lies on disk, and the order is read from existing indexes, not sorted out of
 * the whole table.
 */
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { planCost, type PlanCost, type SentQuery } from '../../infrastructure/database/planCost.testUtil';
import { buildSftDataset } from './trainingDataset';

vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });

const operational = (name: string) => readFileSync(new URL(`../../../transactional-migrations/${name}`, import.meta.url), 'utf8');
/** The statements of 0013 about `run_model_outcomes`: its table and its indexes. */
const outcomesDdl = () => operational('0013_run_telemetry.sql').replace(/--.*$/gm, '').split(';')
  .filter((s) => /^\s*CREATE (TABLE|UNIQUE INDEX|INDEX)[\s\S]*\brun_model_outcomes\b/.test(s)).join(';');

let pg: PGlite;
let db: Db;
const queries: SentQuery[] = [];
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(operational('0001_operational_ledger.sql'));
  await pg.exec(outcomesDdl());
  await pg.exec(`BEGIN; ${operational('0042_llm_usage_execution_index.sql')} COMMIT;`);
  db = drizzle(pg, { logger: { logQuery: (text, params) => void queries.push({ text, params }) } }) as unknown as Db;
});
afterAll(() => pg.close());
beforeEach(() => { queries.length = 0; });

/** `n` scored runs of tenant 7, `calls` traced calls each, written to disk in the order `by`; `at` (SQL over `g`) is when run `g` ended. */
async function seed(n: number, { calls = 1, by = 'g', at = `now() - (${n} - g) * interval '1 minute'` } = {}) {
  await pg.exec(`TRUNCATE run_model_outcomes, llm_usage_log, llm_traces;
    INSERT INTO run_model_outcomes (id, tenant_id, execution_id, resolved_model, plan, score, terminal_status, created_at)
      SELECT g, 7, g, 'm', 'pro', 0.9, 'completed', ${at} FROM generate_series(1, ${n}) g ORDER BY ${by};
    INSERT INTO llm_usage_log (id, tenant_id, model, execution_id, trace_id)
      SELECT g * 100 + c, 7, 'm', g, 't' || g || '.' || c FROM generate_series(1, ${n}) g, generate_series(1, ${calls}) c ORDER BY ${by}, c;
    INSERT INTO llm_traces (trace_id, tenant_id, success, request_body, response_body)
      SELECT 't' || g || '.' || c, 7, true, 'p' || g || '.' || c, 'done' FROM generate_series(1, ${n}) g, generate_series(1, ${calls}) c ORDER BY ${by};
    ANALYZE run_model_outcomes; ANALYZE llm_usage_log; ANALYZE llm_traces;`);
}

/** The prompts of one uncached export. */
async function exported(limit: number): Promise<string[]> {
  __clearL1CacheForTests();
  return (await buildSftDataset({} as Env, db, 7, { limit })).map((r) => r.prompt);
}

describe('the rows a bounded SFT export keeps', () => {
  it('regression: the newest runs, the same ones however the ledger lies on disk', async () => {
    const kept: string[][] = [];
    for (const by of ['g', 'g DESC', 'md5(g::text)']) {
      await seed(50, { by });
      kept.push(await exported(5));
    }
    expect(kept).toEqual(Array.from({ length: 3 }, () => ['p50.1', 'p49.1', 'p48.1', 'p47.1', 'p46.1']));
  });

  it('regression: runs that ended at one instant are told apart by their id', async () => {
    for (const by of ['g', 'md5(g::text)']) {
      await seed(50, { by, at: `timestamp '2026-01-01'` });
      expect(await exported(3)).toEqual(['p50.1', 'p49.1', 'p48.1']);
    }
  });

  it('regression: calls cut at the limit are the newest calls of the newest run', async () => {
    for (const by of ['g', 'md5(g::text)']) {
      await seed(20, { calls: 4, by });
      expect(await exported(6)).toEqual(['p20.4', 'p20.3', 'p20.2', 'p20.1', 'p19.4', 'p19.3']);
    }
  });

  it('is read from the existing indexes: ten times the runs, no more rows read', async () => {
    const costs: PlanCost[][] = [];
    for (const n of [1_000, 10_000]) {
      await seed(n);
      queries.length = 0;
      expect(await exported(10)).toHaveLength(10);
      const statements = [...queries];
      expect(statements).toHaveLength(2);
      costs.push([await planCost(pg, statements[0]!), await planCost(pg, statements[1]!)]);
    }
    const [runs, calls] = costs[1]!;
    expect(runs!.indexes).toEqual(['idx_run_model_outcomes_tenant_created']);
    // The ten runs, and the next one: a sort within one instant must see where the instant ends.
    expect(runs!.rowsRead).toBeLessThanOrEqual(11);
    expect(calls!.indexes).toContain('idx_tx_llm_usage_execution');
    expect(calls!.rowsRead).toBeLessThanOrEqual(20);
  });
});
