/**
 * AUTH-G024 — run state is revocation for the Stage Sandbox token: only a `running` run takes
 * a result, only a `queued` run is claimed. Against a real Postgres (PGlite), because the
 * guard is a WHERE clause.
 */
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { claimStageSandboxRun, completeStageSandboxRun } from './stageSandboxRuns';

const pg = new PGlite();
const db = drizzle(pg) as unknown as Db;
const RUNNING = '00000000-0000-4000-8000-000000000001';
const PASSED = '00000000-0000-4000-8000-000000000002';
const QUEUED = '00000000-0000-4000-8000-000000000003';
const SNAP = '00000000-0000-4000-8000-0000000000aa';

beforeAll(async () => {
  await pg.exec(`
    CREATE TABLE stage_sandbox_runs (id uuid PRIMARY KEY, tenant_id integer, snapshot_id uuid, harness varchar(16),
      status varchar(16), findings jsonb, summary text, error_message text, duration_ms integer,
      started_at timestamp, finished_at timestamp, updated_at timestamp DEFAULT now());
  `);
  await pg.query(`INSERT INTO stage_sandbox_runs (id, tenant_id, snapshot_id, harness, status, summary) VALUES
    ($1, 9, $4, 'runtime', 'running', NULL), ($2, 9, $4, 'runtime', 'passed', 'verdict'), ($3, 9, $4, 'runtime', 'queued', NULL)`,
  [RUNNING, PASSED, QUEUED, SNAP]);
}, 60_000);

afterAll(() => pg.close());

const report = (runId: string, tenantId = 9) => ({ runId, tenantId, status: 'error' as const, summary: 'overwritten' });

describe('regression: completeStageSandboxRun only takes a result for a running run', () => {
  it('a terminal run cannot be overwritten', async () => {
    expect(await completeStageSandboxRun(db, report(PASSED))).toBe(false);
    const { rows } = await pg.query<{ status: string; summary: string }>('SELECT status, summary FROM stage_sandbox_runs WHERE id = $1', [PASSED]);
    expect(rows[0]).toEqual({ status: 'passed', summary: 'verdict' });
  });

  it('a never-claimed (queued) run cannot be reported', async () => {
    expect(await completeStageSandboxRun(db, report(QUEUED))).toBe(false);
  });

  it('another tenant\'s id resolves to nothing', async () => {
    expect(await completeStageSandboxRun(db, report(RUNNING, 10))).toBe(false);
  });

  it('a running run takes its result exactly once', async () => {
    expect(await completeStageSandboxRun(db, { ...report(RUNNING), status: 'passed' })).toBe(true);
    expect(await completeStageSandboxRun(db, report(RUNNING))).toBe(false);
  });
});

describe('regression: claimStageSandboxRun only flips a queued run', () => {
  it('claims a queued run once, and never a running or finished one', async () => {
    expect(await claimStageSandboxRun(db, { runId: PASSED, tenantId: 9 })).toBeNull();
    expect(await claimStageSandboxRun(db, { runId: QUEUED, tenantId: 9 })).toMatchObject({ snapshotId: SNAP, harness: 'runtime' });
    expect(await claimStageSandboxRun(db, { runId: QUEUED, tenantId: 9 })).toBeNull();
  });
});
