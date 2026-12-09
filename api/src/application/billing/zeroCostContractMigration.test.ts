import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getTableColumns } from 'drizzle-orm';
import { agentHosts, tenantApiKeys, tenants } from '../../infrastructure/database/schema';

const repo = resolve(__dirname, '..', '..', '..', '..');
const migrations = resolve(repo, 'api/migrations');
/** Reading throws if the migration is missing, so these assertions never silently skip. */
const contract = readFileSync(resolve(migrations, '1400_zero_cost_contract_prepare.sql'), 'utf8')
  .replace(/--[^\n]*/g, ''); // assert on SQL, not on the prose describing it
const identitySchema = readFileSync(
  resolve(repo, 'api/src/infrastructure/database/schema/identity.ts'),
  'utf8',
);

const HELD_TENANT_COLUMNS = ['paid_overflow_daily_cap', 'premium_daily_cap', 'image_credits_daily_limit'];

/**
 * Zero-cost Phase 6 contract (HOST-G043), expand/contract across pushes:
 *  - 1400 = push 1: prepares (backfill, NOT NULL) and drops nothing.
 *  - push 2a = the Drizzle schema stops declaring the four retired columns (identity.ts).
 *  - push 2b = the drop SQL, HELD outside api/migrations until 2a's Release has deployed, because the
 *    deploy runs migrations before the new Worker goes live and the old Worker's select() would fail.
 */
describe('1400 — zero-cost contract migration (push 1: prepare)', () => {
  it('is the only 1400 migration', () => {
    expect(readdirSync(migrations).filter((f) => f.startsWith('1400_'))).toEqual(['1400_zero_cost_contract_prepare.sql']);
  });

  it('regression: contract drops are held until the new Worker is live', () => {
    expect(contract).not.toMatch(/DROP\s+COLUMN/i);
    for (const column of HELD_TENANT_COLUMNS) expect(contract).not.toContain(column);
    // No migration in api/migrations drops any of the four columns (push 2b is held outside the repo).
    const all = readdirSync(migrations)
      .filter((f) => f.endsWith('.sql'))
      .map((f) => readFileSync(resolve(migrations, f), 'utf8').replace(/--[^\n]*/g, ''))
      .join('\n');
    for (const column of HELD_TENANT_COLUMNS) {
      expect(all).not.toMatch(new RegExp(`DROP\\s+(COLUMN\\s+)?(IF\\s+EXISTS\\s+)?${column}\\b`, 'i'));
    }
    // `scopes` as a whole word: `scopes_json` is a different identifier and `\b` does not split on `_`.
    expect(all).not.toMatch(/DROP\s+(COLUMN\s+)?(IF\s+EXISTS\s+)?scopes\b/i);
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
