/**
 * The labelled-trace read against REAL Postgres (PGlite), over the operational DDL (0001 and 0042): the
 * usage rows it reads as the tenant's ledger grows to 100, 1 000 and 10 000 calls around the same runs.
 */
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { and, eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { llmTraces, llmUsageLog } from '../../infrastructure/database/schema';
import { planCost, type PlanCost } from '../../infrastructure/database/planCost.testUtil';

vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });

const RUNS = [1, 2, 3, 4, 5];
const operational = (name: string) => readFileSync(new URL(`../../../transactional-migrations/${name}`, import.meta.url), 'utf8');

let pg: PGlite;
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(operational('0001_operational_ledger.sql'));
  await pg.exec(`BEGIN; ${operational('0042_llm_usage_execution_index.sql')} COMMIT;`);
});
afterAll(() => pg.close());

/** The statement `readLabeledTraces` sends to the ledger for {@link RUNS}. */
const tracesOfRuns = () => drizzle(pg)
  .select({ executionId: llmUsageLog.executionId, traceId: llmTraces.traceId, requestBody: llmTraces.requestBody, responseBody: llmTraces.responseBody })
  .from(llmUsageLog)
  .innerJoin(llmTraces, eq(llmTraces.traceId, llmUsageLog.traceId))
  .where(and(eq(llmUsageLog.tenantId, 7), inArray(llmUsageLog.executionId, RUNS), eq(llmTraces.success, true)))
  .limit(500);

describe('the labelled-trace read at 100, 1 000 and 10 000 ledger rows', () => {
  it('regression: reads the calls of the runs asked for, not the tenant ledger', async () => {
    const costs: PlanCost[] = [];
    for (const n of [100, 1_000, 10_000]) {
      await pg.exec(`TRUNCATE llm_usage_log, llm_traces;
        INSERT INTO llm_usage_log (tenant_id, model, execution_id, trace_id)
          SELECT 7, 'm', CASE WHEN g <= ${RUNS.length} THEN g WHEN g % 2 = 0 THEN 1000 + g END, 't' || g FROM generate_series(1, ${n}) g;
        INSERT INTO llm_traces (trace_id, tenant_id, success) SELECT 't' || g, 7, true FROM generate_series(1, ${n}) g;
        ANALYZE llm_usage_log; ANALYZE llm_traces;`);
      expect(await tracesOfRuns()).toHaveLength(RUNS.length);
      const { sql: text, params } = tracesOfRuns().toSQL();
      costs.push(await planCost(pg, { text, params }));
    }
    expect(costs[2]!.indexes).toContain('idx_tx_llm_usage_execution');
    // One ledger row and one trace per run. (A small llm_traces is cheaper to scan than to probe, so the
    // smaller sizes read more, never less.)
    expect(costs[2]!.rowsRead).toBeLessThanOrEqual(2 * RUNS.length);
    expect(costs[2]!.rowsRead).toBeLessThanOrEqual(costs[1]!.rowsRead);
  });
});
