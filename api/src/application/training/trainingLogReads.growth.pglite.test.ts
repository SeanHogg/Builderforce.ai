/**
 * Training log reads against REAL Postgres (PGlite), over the DDL of 0022 and 1432: what one poll of the
 * tail reads at 100, 1 000 and 10 000 lines, and that the tail delivers every line exactly once.
 */
import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { planCost, type PlanCost, type SentQuery } from '../../infrastructure/database/planCost.testUtil';
import { readTrainingLogs, readTrainingLogsAfter, type TrainingLogCursor } from './trainingLogReads';

vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });

const SIZES = [100, 1_000, 10_000] as const;
const NEW_LINES = 5;
const PAGE = 500;

const migration = (name: string) => readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), 'utf8');
const ide = migration('0022_ide_tables.sql');

let pg: PGlite;
let db: Db;
const sent: SentQuery[] = [];

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec('CREATE TABLE ide_training_jobs (id text PRIMARY KEY)');
  await pg.exec(/CREATE TABLE IF NOT EXISTS ide_training_logs \([\s\S]*?\n\);/.exec(ide)![0]);
  await pg.exec(/CREATE INDEX IF NOT EXISTS idx_ide_training_logs_job_id [^;]*;/.exec(ide)![0]);
  await pg.exec(`BEGIN; ${migration('1432_ide_training_logs_tail_index.sql')} COMMIT;`);
  await pg.exec(`INSERT INTO ide_training_jobs VALUES ('job'), ('other')`);
  db = drizzle(pg, { logger: { logQuery: (text, params) => void sent.push({ text, params }) } }) as unknown as Db;
});
afterAll(() => pg.close());
beforeEach(() => pg.exec('TRUNCATE ide_training_logs'));

/** `n` lines of `job`, a microsecond-precise second apart, zero-padded ids in time order. */
const lines = (job: string, n: number) => pg.exec(`
  INSERT INTO ide_training_logs (id, job_id, message, created_at)
  SELECT '${job}-' || lpad(g::text, 6, '0'), '${job}', 'line ' || g, timestamptz '2026-12-01 00:00:00.000789+00' + g * interval '1 second'
    FROM generate_series(1, ${n}) g;
  ANALYZE ide_training_logs;`);

/** The cursor a watcher holds once it has read all but the job's last `behind` lines. */
async function cursorBehind(n: number, behind: number): Promise<TrainingLogCursor> {
  const id = `job-${String(n - behind).padStart(6, '0')}`;
  const { rows } = await pg.query<{ at: string }>('SELECT created_at::text AS at FROM ide_training_logs WHERE id = $1', [id]);
  return { createdAt: rows[0]!.at, id };
}

async function costAt(n: number, read: () => Promise<number>, expected: number): Promise<PlanCost> {
  sent.length = 0;
  expect(await read()).toBe(expected);
  expect(sent).toHaveLength(1);
  return planCost(pg, sent[0]!);
}

describe('training log reads at 100, 1 000 and 10 000 lines', () => {
  it('regression: one poll of the tail reads the new lines, not the job', async () => {
    const costs: PlanCost[] = [];
    for (const n of SIZES) {
      await pg.exec('TRUNCATE ide_training_logs');
      await lines('other', n);
      await lines('job', n);
      const cursor = await cursorBehind(n, NEW_LINES);
      costs.push(await costAt(n, async () => (await readTrainingLogsAfter(db, 'job', cursor, PAGE)).rows.length, NEW_LINES));
    }
    // At 100 lines the table is a page or two and Postgres scans it whole; past that it seeks. The
    // cursor's own line may be read and rejected by the tie-break.
    for (const cost of costs.slice(1)) expect(cost.rowsRead).toBeLessThanOrEqual(NEW_LINES + 1);
    expect(costs[2]!.rowsRead).toBe(costs[1]!.rowsRead);
    expect(costs[2]!.indexes).toEqual(['idx_ide_training_logs_job_created']);
  });

  it('regression: the log list reads its page, however long the job', async () => {
    const costs: PlanCost[] = [];
    for (const n of SIZES) {
      await pg.exec('TRUNCATE ide_training_logs');
      await lines('job', n);
      costs.push(await costAt(n, async () => (await readTrainingLogs(db, 'job', PAGE)).length, Math.min(n, PAGE)));
    }
    expect(costs.map((c) => c.rowsRead)).toEqual([100, PAGE, PAGE]);
  });
});

describe('the tail delivers every line exactly once', () => {
  it('regression: a line with a microsecond timestamp is not delivered again by the next poll', async () => {
    await lines('job', 3);
    const first = await readTrainingLogsAfter(db, 'job', null, PAGE);
    expect(first.rows.map((r) => r.message)).toEqual(['line 1', 'line 2', 'line 3']);
    const again = await readTrainingLogsAfter(db, 'job', first.cursor, PAGE);
    expect(again.rows).toEqual([]);
    // Nothing new keeps the cursor, so the poll after it still resumes from the same line.
    expect(again.cursor).toEqual(first.cursor);
  });

  it('regression: lines written in the same instant are not lost at a page boundary', async () => {
    await pg.exec(`INSERT INTO ide_training_logs (id, job_id, message, created_at)
      SELECT 'id-' || g, 'job', 'line ' || g, timestamptz '2026-12-01 00:00:00.5+00' FROM generate_series(1, 5) g`);
    const seen: string[] = [];
    let cursor: TrainingLogCursor | null = null;
    for (;;) {
      const page: Awaited<ReturnType<typeof readTrainingLogsAfter>> = await readTrainingLogsAfter(db, 'job', cursor, 2);
      if (page.rows.length === 0) break;
      seen.push(...page.rows.map((r) => r.message));
      cursor = page.cursor;
    }
    expect(seen).toEqual(['line 1', 'line 2', 'line 3', 'line 4', 'line 5']);
  });

  it('1432 re-runs cleanly and leaves the one index', async () => {
    await pg.exec(`BEGIN; ${migration('1432_ide_training_logs_tail_index.sql')} COMMIT;`);
    const { rows } = await pg.query<{ indexname: string }>(`SELECT indexname FROM pg_indexes WHERE tablename = 'ide_training_logs' ORDER BY 1`);
    expect(rows.map((r) => r.indexname)).toEqual(['ide_training_logs_pkey', 'idx_ide_training_logs_job_created']);
  });
});
