import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { Db } from '../../../infrastructure/database/connection';
import { claimConversionTask, CONVERSION_WRITE_PATHS } from './conversionRunLock';

vi.mock('../../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));
vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

let pg: PGlite;
let db: Db;
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    CREATE TABLE tasks (
      id integer PRIMARY KEY, tenant_id integer DEFAULT 3, project_id bigint DEFAULT 7,
      status text DEFAULT 'todo', archived boolean DEFAULT false, write_paths jsonb,
      created_at timestamp DEFAULT now() - interval '1 hour'
    );
    CREATE TABLE executions (
      id serial PRIMARY KEY, tenant_id integer DEFAULT 3, task_id integer,
      status text DEFAULT 'running', mode text DEFAULT 'live', parent_execution_id integer
    );
  `);
  db = drizzle(pg) as unknown as Db;
});
afterAll(async () => { await pg.close(); });
beforeEach(async () => {
  await pg.exec('TRUNCATE tasks, executions');
  await pg.query('INSERT INTO tasks (id, write_paths) SELECT i, $1::jsonb FROM generate_series(1, 9) i', [JSON.stringify(CONVERSION_WRITE_PATHS)]);
});

const claim = () => claimConversionTask(db, 3, 7, async () => 100);

it('regression: an older restarted conversion still blocks after more than five newer tickets', async () => {
  await pg.exec("INSERT INTO executions (task_id, status) VALUES (1, 'paused')");
  expect(await claim()).toEqual({ ok: false, open: 1 });
});

it('regression: archiving or closing the ticket never releases a live conversion', async () => {
  await pg.exec('INSERT INTO executions (task_id) VALUES (2); UPDATE tasks SET archived = true WHERE id = 2');
  expect(await claim()).toEqual({ ok: false, open: 2 });
  await pg.exec("UPDATE tasks SET archived = false, status = 'done' WHERE id = 2");
  expect(await claim()).toEqual({ ok: false, open: 2 });
  await pg.exec("UPDATE executions SET status = 'completed'");
  expect(await claim()).toEqual({ ok: true, taskId: 100 });
});

it('regression: live work must match tenant, project and conversion scope and be a real top-level run', async () => {
  await pg.exec(`
    UPDATE tasks SET tenant_id = 4 WHERE id = 1;
    UPDATE tasks SET project_id = 8 WHERE id = 2;
    UPDATE tasks SET write_paths = '[]' WHERE id = 3;
    INSERT INTO executions (task_id, tenant_id) VALUES (1, 3), (2, 3), (3, 3), (4, 4);
    INSERT INTO executions (task_id, mode) VALUES (5, 'rehearsal');
    INSERT INTO executions (task_id, parent_execution_id) VALUES (6, 1);
  `);
  expect(await claim()).toEqual({ ok: true, taskId: 100 });
});

it('regression: startup grace applies only to a recent open ticket', async () => {
  await pg.exec("UPDATE tasks SET created_at = now() WHERE id IN (1, 2, 3); UPDATE tasks SET archived = true WHERE id = 2; UPDATE tasks SET status = 'done' WHERE id = 3");
  expect(await claim()).toEqual({ ok: false, open: 1 });
  await pg.exec("UPDATE tasks SET created_at = now() - interval '6 minutes' WHERE id = 1");
  expect(await claim()).toEqual({ ok: true, taskId: 100 });
});
