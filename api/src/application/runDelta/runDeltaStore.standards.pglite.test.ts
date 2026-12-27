/**
 * Migration 1421 + the run-delta writer/reads against REAL Postgres (PGlite): the standards ledger and the duplication counts
 * `summarizeRunDelta` computes are stored with the run (insert AND revise) and read back by the history reads; a row stored
 * before 1421 (NULL) reads with both fields absent.
 */
import { ENGINEERING_STANDARDS } from '@builderforce/agent-tools';
import type { DuplicationCounts } from '@builderforce/agent-tools/run-delta';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db, Tx } from '../../infrastructure/database/connection';
import { readRunDeltaRecord, type ImportedRunDelta } from '../../domain/runDelta/runDeltaRecord';
import { delta, ENTITY, payload } from '../sync/importers/__fixtures__/runDeltaFixture';
import { RUN_DELTA_MIGRATION_SQL } from './__fixtures__/runDeltaMigration';
import { listProjectRunDeltas, runDeltasOfRun, runDeltaWriter } from './runDeltaStore';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

let pg: PGlite;
let db: ReturnType<typeof drizzle>;
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec('CREATE TABLE tenants (id integer PRIMARY KEY); INSERT INTO tenants (id) VALUES (7);');
  await pg.exec(RUN_DELTA_MIGRATION_SQL);
  db = drizzle(pg);
});
afterAll(async () => { await pg.close(); });
beforeEach(async () => { await pg.exec('DELETE FROM run_deltas'); });

const side = (groups: number) => ({ groups, members: groups * 2, byMatch: { exact: groups, near: 0, 'same-name': 0 }, cloneGroups: 0, unusedExports: 0, unusedFiles: 0 });
const DUPLICATION: DuplicationCounts = { measured: true, before: side(1), after: side(2), scopeBefore: side(0), scopeAfter: side(1), survivors: [] };

/** The fixture delta as the importer reduces it, with the application's standards registry handed in (or not). */
function imported(standards = true): ImportedRunDelta {
  const parsed = readRunDeltaRecord(
    payload({ projectId: 5 }, delta()), ENTITY, '2026-01-01T00:00:00.000Z', (raw) => new Date(String(raw)), standards ? ENGINEERING_STANDARDS : undefined,
  );
  if (!parsed.ok) throw new Error(parsed.detail);
  return parsed.value;
}
const inTx = <T>(work: (tx: Tx) => Promise<T>): Promise<T> => db.transaction((tx) => work(tx as unknown as Tx));
/** The PGlite drizzle handle as the reads take it (the same query builder; only the driver type differs). */
const asDb = (): Db => db as unknown as Db;

describe('migration 1421 + run-delta standards/duplication (PGlite)', () => {
  it('re-runs cleanly (expand only, idempotent)', async () => {
    await expect(pg.exec(RUN_DELTA_MIGRATION_SQL)).resolves.toBeDefined();
  });

  it('regression: the standards ledger and duplication counts computed at import are stored and read back', async () => {
    const base = imported();
    expect(base.summary.standards?.length).toBe(ENGINEERING_STANDARDS.length);
    const value: ImportedRunDelta = { ...base, summary: { ...base.summary, duplication: DUPLICATION } };
    await inTx((tx) => runDeltaWriter(tx).insert(7, 5, value));
    const [listed] = await listProjectRunDeltas(asDb(), 7, 5, 10, null);
    expect(listed!.standards).toEqual(value.summary.standards);
    expect(listed!.duplication).toEqual(DUPLICATION);
    const [ofRun] = await runDeltasOfRun(asDb(), 7, value.summary.runId);
    expect(ofRun!.standards).toEqual(value.summary.standards);
  });

  it('regression: a revision rewrites the stored ledger', async () => {
    const first = imported(false);
    await inTx((tx) => runDeltaWriter(tx).insert(7, 5, first));
    expect((await listProjectRunDeltas(asDb(), 7, 5, 10, null))[0]).not.toHaveProperty('standards');
    const revised = imported();
    expect(await inTx((tx) => runDeltaWriter(tx).revise!(7, 5, revised))).toEqual({ status: 'revised' });
    expect((await listProjectRunDeltas(asDb(), 7, 5, 10, null))[0]!.standards).toEqual(revised.summary.standards);
  });

  it('regression: a row stored before 1421 (NULL columns) reads with neither field', async () => {
    await inTx((tx) => runDeltaWriter(tx).insert(7, 5, imported()));
    await pg.exec('UPDATE run_deltas SET standards = NULL, duplication = NULL');
    const [row] = await listProjectRunDeltas(asDb(), 7, 5, 10, null);
    expect(row).not.toHaveProperty('standards');
    expect(row).not.toHaveProperty('duplication');
  });
});
