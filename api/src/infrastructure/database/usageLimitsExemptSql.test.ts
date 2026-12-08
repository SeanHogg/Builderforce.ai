import { describe, it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { buildDatabase } from './connection';
import { tenantMembers, users } from './schema';
import { usageLimitsExemptSql } from './usageLimitsExemptSql';

/** `.toSQL()` renders without dialling the (fake) connection string. */
const db = buildDatabase({ NEON_DATABASE_URL: 'postgresql://user:pw@localhost/db' } as Parameters<typeof buildDatabase>[0]);

describe('usageLimitsExemptSql', () => {
  it('is coalesce(override, superadmin) — the override first, the superadmin default second', () => {
    const q = db.select({ exempt: usageLimitsExemptSql() }).from(users).where(eq(users.id, 'u1')).toSQL().sql;
    // Drizzle drops the table qualifier in a single-table selection list; it keeps it in a join.
    expect(q).toMatch(/coalesce\((?:"users"\.)?"usage_limits_exempt", (?:"users"\.)?"is_superadmin"\)/);
  });

  it('stays qualified inside a join (the tenant exempt-member and membership reads)', () => {
    const q = db.select({ exempt: usageLimitsExemptSql() }).from(tenantMembers).innerJoin(users, eq(users.id, tenantMembers.userId)).toSQL().sql;
    expect(q).toContain('coalesce("users"."usage_limits_exempt", "users"."is_superadmin")');
  });

  it('can filter on the verdict', () => {
    const q = db.select({ id: users.id }).from(users).where(eq(usageLimitsExemptSql(), true)).toSQL().sql;
    expect(q).toMatch(/where coalesce\("users"\."usage_limits_exempt", "users"\."is_superadmin"\) = \$1/);
  });
});
