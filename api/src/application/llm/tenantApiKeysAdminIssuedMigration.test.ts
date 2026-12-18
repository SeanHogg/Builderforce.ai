/**
 * Migration 1415 (security review MED-1 + SEC-G022 follow-up), run for real on PGlite over the
 * columns it touches:
 *   - the one-time backfill marks an admin-console key ONLY when the creator is a superadmin who is not
 *     an active member, the key has no device `client`, AND the key carries the admin route's default
 *     name or the creator never had any member row in that workspace;
 *   - an ambiguous superadmin key (a former member's, renamed) stays unmarked: fail-closed;
 *   - deleting a user revokes the keys they minted; already creator-less keys are untouched (VIEWER).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
// The same splitter migrate.mjs uses.
import { splitSqlStatements } from '../../../scripts/lib/splitSqlStatements.mjs';
import { ADMIN_ISSUED_KEY_DEFAULT_NAME } from './mintTenantApiKey';

const migration = readFileSync(resolve(__dirname, '..', '..', '..', 'migrations', '1415_tenant_api_keys_admin_issued.sql'), 'utf8');

const KEY = {
  adminDefaultName: '00000000-0000-0000-0000-000000000001', // superadmin, former member, default admin name → marked
  adminNeverMember: '00000000-0000-0000-0000-000000000002', // superadmin, no member row at all, custom name → marked
  ambiguous:        '00000000-0000-0000-0000-000000000003', // superadmin, former member, custom name → NOT marked
  adminDevice:      '00000000-0000-0000-0000-000000000004', // superadmin, never member, device client → NOT marked
  adminMember:      '00000000-0000-0000-0000-000000000005', // superadmin, ACTIVE member → NOT marked
  plainRemoved:     '00000000-0000-0000-0000-000000000006', // non-superadmin, removed → NOT marked
  creatorless:      '00000000-0000-0000-0000-000000000007', // no creator → NOT marked, survives deletes
} as const;

describe('1415 — tenant_api_keys.admin_issued', () => {
  let pg: PGlite;

  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(`
      CREATE TABLE users (id varchar(36) PRIMARY KEY, is_superadmin boolean NOT NULL DEFAULT false);
      CREATE TABLE tenant_members (tenant_id integer NOT NULL, user_id varchar(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE, is_active boolean NOT NULL DEFAULT true);
      CREATE TABLE tenant_api_keys (
        id uuid PRIMARY KEY, tenant_id integer NOT NULL, name varchar(255) NOT NULL,
        created_by_user_id varchar(36) REFERENCES users(id) ON DELETE SET NULL,
        client varchar(32), last_used_at timestamptz, revoked_at timestamptz);
      INSERT INTO users VALUES ('sa', true), ('dev', false);
      -- 'sa' was a member of 1 (now inactive) and never of 2; 'sa' is an active member of 3; 'dev' was removed from 1.
      INSERT INTO tenant_members VALUES (1, 'sa', false), (3, 'sa', true), (1, 'dev', false);
    `);
    await pg.query(
      `INSERT INTO tenant_api_keys (id, tenant_id, name, created_by_user_id, client) VALUES
        ($1, 1, $8, 'sa', NULL),
        ($2, 2, 'Integration for Acme', 'sa', NULL),
        ($3, 1, 'My key', 'sa', NULL),
        ($4, 2, $8, 'sa', 'vscode'),
        ($5, 3, $8, 'sa', NULL),
        ($6, 1, 'Tenant API Key', 'dev', NULL),
        ($7, 1, 'Legacy', NULL, NULL)`,
      [KEY.adminDefaultName, KEY.adminNeverMember, KEY.ambiguous, KEY.adminDevice, KEY.adminMember, KEY.plainRemoved, KEY.creatorless, ADMIN_ISSUED_KEY_DEFAULT_NAME],
    );
    // One transaction per file, as migrate.mjs runs it (so `SET LOCAL` has a transaction to live in).
    await pg.transaction(async (tx) => {
      for (const stmt of splitSqlStatements(migration)) await tx.exec(stmt);
    });
  });

  afterAll(async () => { await pg.close(); });

  const marked = async (id: string) =>
    (await pg.query<{ admin_issued: boolean }>(`SELECT admin_issued FROM tenant_api_keys WHERE id = $1`, [id])).rows[0]?.admin_issued;

  it('regression: marks a superadmin non-member key carrying the admin route\'s default name', async () => {
    expect(await marked(KEY.adminDefaultName)).toBe(true);
  });

  it('regression: marks a superadmin key in a workspace the creator never had a member row in', async () => {
    expect(await marked(KEY.adminNeverMember)).toBe(true);
  });

  it('regression: leaves an ambiguous key (a former member\'s, custom name) unmarked — fail-closed', async () => {
    expect(await marked(KEY.ambiguous)).toBe(false);
  });

  it('regression: never marks a device key, an active member\'s key, a non-superadmin\'s key or a creator-less key', async () => {
    for (const id of [KEY.adminDevice, KEY.adminMember, KEY.plainRemoved, KEY.creatorless]) expect(await marked(id)).toBe(false);
  });

  it('regression: deleting a user revokes the keys they minted; a creator-less key is untouched', async () => {
    await pg.exec(`DELETE FROM users WHERE id = 'dev'`);
    const rows = (await pg.query<{ id: string; revoked_at: Date | null; created_by_user_id: string | null }>(
      `SELECT id, revoked_at, created_by_user_id FROM tenant_api_keys WHERE id IN ($1, $2)`,
      [KEY.plainRemoved, KEY.creatorless],
    )).rows;
    const removed = rows.find((r) => r.id === KEY.plainRemoved);
    const legacy = rows.find((r) => r.id === KEY.creatorless);
    expect(removed?.revoked_at).not.toBeNull();
    expect(removed?.created_by_user_id).toBeNull();
    expect(legacy?.revoked_at).toBeNull();
  });

  it('is idempotent: running it again changes nothing', async () => {
    await pg.transaction(async (tx) => {
      for (const stmt of splitSqlStatements(migration)) await tx.exec(stmt);
    });
    expect(await marked(KEY.ambiguous)).toBe(false);
    expect(await marked(KEY.adminDefaultName)).toBe(true);
  });
});
