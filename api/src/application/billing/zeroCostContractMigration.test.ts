import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { getTableColumns } from 'drizzle-orm';
import { agentHosts, tenantApiKeys, tenants } from '../../infrastructure/database/schema';
// splitSqlStatements is exported from api/scripts/lib/splitSqlStatements.mjs (same splitter migrate.mjs uses).
import { splitSqlStatements } from '../../../scripts/lib/splitSqlStatements.mjs';

const repo = resolve(__dirname, '..', '..', '..', '..');
const migrations = resolve(repo, 'api/migrations');
/** Reading throws if the migration is missing, so these assertions never silently skip. */
const contract = readFileSync(resolve(migrations, '1400_zero_cost_contract_prepare.sql'), 'utf8')
  .replace(/--[^\n]*/g, ''); // assert on SQL, not on the prose describing it
const identitySchema = readFileSync(
  resolve(repo, 'api/src/infrastructure/database/schema/identity.ts'),
  'utf8',
);

const DROP_FILE = '1404_zero_cost_contract_drop.sql';
const dropRaw = readFileSync(resolve(migrations, DROP_FILE), 'utf8');
const drop = dropRaw.replace(/--[^\n]*/g, '');

const HELD_TENANT_COLUMNS = ['paid_overflow_daily_cap', 'premium_daily_cap', 'image_credits_daily_limit'];

/**
 * Zero-cost Phase 6 contract (HOST-G043), expand/contract across pushes:
 *  - 1400 = push 1: prepares (backfill, NOT NULL) and drops nothing.
 *  - push 2a = the Drizzle schema stops declaring the four retired columns (identity.ts).
 *  - push 2b = 1404_zero_cost_contract_drop.sql, shipped after 2a's Release deployed, because the
 *    deploy runs migrations before the new Worker goes live and the old Worker's select() would fail.
 */
describe('1400 — zero-cost contract migration (push 1: prepare)', () => {
  it('is the only 1400 migration', () => {
    expect(readdirSync(migrations).filter((f) => f.startsWith('1400_'))).toEqual(['1400_zero_cost_contract_prepare.sql']);
  });

  it('regression: 1400 drops nothing (the drops live in 1404)', () => {
    expect(contract).not.toMatch(/DROP\s+COLUMN/i);
    for (const column of HELD_TENANT_COLUMNS) expect(contract).not.toContain(column);
  });

  it('regression: 1404 drops tenant_api_keys.scopes and the three retired tenant caps, each with IF EXISTS', () => {
    expect(drop).toMatch(/ALTER\s+TABLE\s+tenant_api_keys\s+DROP\s+COLUMN\s+IF\s+EXISTS\s+scopes\s*;/i);
    for (const column of HELD_TENANT_COLUMNS) {
      expect(drop).toMatch(new RegExp(`DROP\\s+COLUMN\\s+IF\\s+EXISTS\\s+${column}\\b`, 'i'));
    }
  });

  it('regression: 1404 carries text scope lists into scopes_json BEFORE dropping scopes, only where scopes_json IS NULL', () => {
    const backfill = drop.search(/UPDATE\s+tenant_api_keys\s+SET\s+scopes_json\s*=\s*r\.scopes::jsonb/i);
    const dropScopes = drop.search(/DROP\s+COLUMN\s+IF\s+EXISTS\s+scopes\s*;/i);
    expect(backfill).toBeGreaterThan(-1);
    expect(dropScopes).toBeGreaterThan(backfill);
    expect(drop).toMatch(/scopes\s+IS\s+NOT\s+NULL\s+AND\s+scopes_json\s+IS\s+NULL/i);
  });

  it('regression: no migration other than 1404 drops the four retired columns', () => {
    const others = readdirSync(migrations)
      .filter((f) => f.endsWith('.sql') && f !== DROP_FILE)
      .map((f) => readFileSync(resolve(migrations, f), 'utf8').replace(/--[^\n]*/g, ''))
      .join('\n');
    for (const column of HELD_TENANT_COLUMNS) {
      expect(others).not.toMatch(new RegExp(`DROP\\s+(COLUMN\\s+)?(IF\\s+EXISTS\\s+)?${column}\\b`, 'i'));
    }
    // `scopes` as a whole word: `scopes_json` is a different identifier and `\b` does not split on `_`.
    expect(others).not.toMatch(/DROP\s+(COLUMN\s+)?(IF\s+EXISTS\s+)?scopes\b/i);
  });

  it('regression: 1404 takes a lock_timeout before any DDL so a contended drop fails instead of queueing reads', () => {
    expect(drop.search(/SET\s+LOCAL\s+lock_timeout/i)).toBe(drop.search(/\S/));
  });

  it('regression: the Drizzle schema no longer declares the retired columns (push 2a)', () => {
    const tenantNames = Object.values(getTableColumns(tenants)).map((c) => c.name);
    for (const column of HELD_TENANT_COLUMNS) {
      expect(tenantNames).not.toContain(column);
      expect(identitySchema).not.toContain(`'${column}'`);
    }
    const keyNames = Object.values(getTableColumns(tenantApiKeys)).map((c) => c.name);
    expect(keyNames).not.toContain('scopes');
    expect(identitySchema).not.toContain("text('scopes')");
    expect(keyNames).toContain('scopes_json');
  });

  it('regression: text scope lists are carried into scopes_json and the text column is not dropped', () => {
    expect(contract).toMatch(/scopes_json\s*=\s*r\.scopes::jsonb/i);
    expect(contract).not.toMatch(/DROP\s+COLUMN\s+IF\s+EXISTS\s+scopes\b/i);
  });

  it('regression: agent_hosts.connected is backfilled, then NOT NULL, and the schema says so', () => {
    const backfill = contract.search(/UPDATE\s+agent_hosts\s+SET\s+connected\s*=\s*false\s+WHERE\s+connected\s+IS\s+NULL/i);
    const notNull = contract.search(/ALTER\s+TABLE\s+agent_hosts\s+ALTER\s+COLUMN\s+connected\s+SET\s+NOT\s+NULL/i);
    expect(backfill).toBeGreaterThan(-1);
    expect(notNull).toBeGreaterThan(backfill);
    expect(agentHosts.connected.notNull).toBe(true);
    // connected_at stays a plain timestamp: only the legacy online-detection branch went.
    expect(agentHosts.connectedAt.name).toBe('connected_at');
  });

  it('regression: limits_effective_from stays NULLABLE (NULL = "not stamped, current limits apply now")', () => {
    expect(contract).not.toMatch(/limits_effective_from/i);
    expect(tenants.limitsEffectiveFrom.notNull).toBe(false);
  });

  it('leaves the held embedding contract (1372) and the 1347 legacy refs alone', () => {
    expect(contract).not.toMatch(/embedding|server_id|numeric_/i);
  });
});

describe('1404 — zero-cost contract drop against real Postgres (push 2b)', () => {
  let pg: PGlite;
  const run = async () => {
    // One transaction per file, as migrate.mjs runs it (so `SET LOCAL` has a transaction to live in).
    await pg.transaction(async (tx) => {
      for (const stmt of splitSqlStatements(dropRaw)) await tx.exec(stmt);
    });
  };

  beforeAll(async () => {
    pg = new PGlite();
    await pg.exec(`CREATE TABLE tenant_api_keys (id uuid PRIMARY KEY, scopes text, scopes_json jsonb)`);
    await pg.exec(`CREATE TABLE tenants (
      id integer PRIMARY KEY, paid_overflow_daily_cap integer, premium_daily_cap integer, image_credits_daily_limit integer)`);
    await pg.exec(`INSERT INTO tenants (id) VALUES (1)`);
    await pg.exec(`INSERT INTO tenant_api_keys (id, scopes, scopes_json) VALUES
      ('00000000-0000-0000-0000-000000000001', '["a"]', NULL),
      ('00000000-0000-0000-0000-000000000002', 'garbage', NULL),
      ('00000000-0000-0000-0000-000000000003', '"str"', NULL),
      ('00000000-0000-0000-0000-000000000004', '["old"]', '["kept"]'::jsonb)`);
  }, 60_000);
  afterAll(async () => { await pg.close(); });

  const scopesJson = async () =>
    (await pg.query<{ id: string; scopes_json: unknown }>(`SELECT id, scopes_json FROM tenant_api_keys ORDER BY id`)).rows
      .map((r) => r.scopes_json);
  const columns = async (table: string) =>
    (await pg.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = $1`, [table])).rows.map((r) => r.column_name);

  it('regression: 1404 copies array scopes, leaves unparseable/non-array rows NULL, keeps a pre-set scopes_json, drops the columns, and is a no-op on a second run', async () => {
    await run();
    expect(await scopesJson()).toEqual([['a'], null, null, ['kept']]);
    const keyCols = await columns('tenant_api_keys');
    expect(keyCols).not.toContain('scopes');
    expect(keyCols).toContain('scopes_json');
    const tenantCols = await columns('tenants');
    for (const column of HELD_TENANT_COLUMNS) expect(tenantCols).not.toContain(column);

    await run(); // idempotent: every drop is IF EXISTS and the backfill block is guarded
    expect(await scopesJson()).toEqual([['a'], null, null, ['kept']]);
  });
});
