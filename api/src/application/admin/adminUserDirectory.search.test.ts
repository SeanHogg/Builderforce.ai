import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { adminDirectoryPageFrom } from './adminDirectoryPage';
import { listAdminUsers } from './adminUserDirectory';

const pg = new PGlite();
const db = drizzle(pg) as unknown as Db;
const id = 'a1b2c3d4-1234-4321-8765-abcdef012345';

beforeAll(async () => {
  await pg.exec(`
    CREATE TABLE users (id varchar(36) PRIMARY KEY, email text, username text,
      display_name text, is_superadmin boolean, usage_limits_exempt boolean, created_at timestamp, account_type text);
    CREATE TABLE tenant_members (user_id varchar(36), tenant_id integer, is_active boolean);
    CREATE TABLE tenants (id integer, plan text, billing_status text, trial_ends_at timestamp, is_demo boolean);
  `);
  await pg.query(`INSERT INTO users (id, email, username, display_name, is_superadmin, usage_limits_exempt) VALUES
    ($1, 'owner@example.test', 'qauser', 'Directory Owner', true, false),
    ('00000000-0000-4000-8000-000000000000', 'other@example.test', 'other', 'Other User', false, NULL)`, [id]);
}, 60_000);

afterAll(() => pg.close());

it.each([id, id.toUpperCase(), '  8765-ABCD  ', 'OWNER@EXAMPLE', 'QAUSER', 'Directory Owner'])(
  'finds the matching account for %s',
  async (q) => {
    const result = await listAdminUsers(db, adminDirectoryPageFrom({ q }));
    expect(result.total).toBe(1);
    expect(result.rows.map((row) => row.id)).toEqual([id]);
  },
);

it('treats wildcard characters in a GUID fragment literally', async () => {
  expect(await listAdminUsers(db, adminDirectoryPageFrom({ q: '8765%CD' }))).toEqual({ rows: [], total: 0 });
});

it('carries the stored usage-limit override and the effective verdict (an enforced superadmin is not exempt)', async () => {
  const { rows } = await listAdminUsers(db, adminDirectoryPageFrom({}));
  const byId = new Map(rows.map((row) => [row.id, row]));
  expect(byId.get(id)).toMatchObject({ isSuperadmin: true, usageLimitsExempt: false, limitsExempt: false });
  expect(byId.get('00000000-0000-4000-8000-000000000000')).toMatchObject({ usageLimitsExempt: null, limitsExempt: false });
});

it('regression: the QA agent service account is absent from the directory (and its total)', async () => {
  await pg.query(`INSERT INTO users (id, email, username, display_name, is_superadmin, usage_limits_exempt, account_type) VALUES
    ('11111111-1111-4111-8111-111111111111', 'qa-agent-t1@qa-agent.invalid', 'qaagent', 'QA agent', false, NULL, 'qa_agent')`);
  const result = await listAdminUsers(db, adminDirectoryPageFrom({}));
  expect(result.rows.map((row) => row.email)).not.toContain('qa-agent-t1@qa-agent.invalid');
  expect(result.total).toBe(2);
  expect((await listAdminUsers(db, adminDirectoryPageFrom({ q: 'qa-agent-t1' }))).total).toBe(0);
});
