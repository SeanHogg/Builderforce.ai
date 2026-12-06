/**
 * The deferred-dispatch sweep's batch size (O8): the rows claimed per pass come from the operation's
 * `batchSize` (default `BATCH_SIZES['deferred-dispatch']`), not a module constant. Same real-Postgres
 * harness as deferredDispatchSweep.pglite.test.ts.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.mock('./cloudToolEvents', () => ({ recordCloudToolEvent: vi.fn(async () => undefined) }));
vi.mock('../../buildRuntimeService', () => ({ buildRuntimeService: vi.fn(() => ({})) }));

let core: Db;
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => core,
}));
vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

import { parkDeferredDispatch } from './deferredDispatch';
import { runDeferredDispatchSweep } from './deferredDispatchSweep';
import { createTickDispatchBudget } from './tickDispatchBudget';
import { BATCH_SIZES } from '../operations/batchSizes';

const migration = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../migrations/${name}`, import.meta.url).href), 'utf8');

let pg: PGlite;
const ENV = { NEON_DATABASE_URL: 'postgres://core' } as unknown as Env;

beforeAll(async () => {
  pg = new PGlite();
  await pg.exec('CREATE TABLE tenants (id serial PRIMARY KEY); CREATE TABLE tasks (id serial PRIMARY KEY);');
  await pg.exec(migration('1333_deferred_dispatches.sql'));
  core = drizzle(pg) as unknown as Db;
});
afterAll(async () => { await pg.close(); });

beforeEach(async () => {
  await pg.exec('TRUNCATE deferred_dispatches, tenants, tasks RESTART IDENTITY');
  await pg.exec('INSERT INTO tenants DEFAULT VALUES; INSERT INTO tasks DEFAULT VALUES; INSERT INTO tasks DEFAULT VALUES;');
});

const park = (taskId: number) =>
  parkDeferredDispatch(core, { tenantId: 1, taskId, kind: 'validation', submittedBy: 'system:validation', payload: '{"a":1}', meta: {} });
const dispatch = () => vi.fn(async () => ({ executionId: 900 }));

describe('runDeferredDispatchSweep batch size', () => {
  it('regression: runDeferredDispatchSweep claims only an explicit batchSize and leaves the rest pending', async () => {
    await park(1);
    await park(2);
    const result = await runDeferredDispatchSweep(ENV, createTickDispatchBudget(), dispatch() as never, { batchSize: 1 });
    expect(result.claimed).toBe(1);
    const states = (await pg.query<{ state: string }>('SELECT state FROM deferred_dispatches ORDER BY id')).rows.map((r) => r.state);
    expect(states).toEqual(['done', 'pending']);
  });

  it('regression: runDeferredDispatchSweep defaults to the deferred-dispatch entry of BATCH_SIZES', async () => {
    await park(1);
    await park(2);
    expect(BATCH_SIZES['deferred-dispatch']).toBeGreaterThanOrEqual(2);
    const result = await runDeferredDispatchSweep(ENV, createTickDispatchBudget(), dispatch() as never);
    expect(result.claimed).toBe(2);
  });
});
