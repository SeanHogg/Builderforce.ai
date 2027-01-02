import { QueryBuilder } from 'drizzle-orm/pg-core';
import { expect, it } from 'vitest';
import { creationSessions, tenants } from '../database/schema';
import { eq } from 'drizzle-orm';
import { agentRunning } from './sessionGroundSql';

const NOW = new Date('2027-01-02T00:00:00Z');

const COMPARED = [
  '"runs"."object_id" = "objects"."id"',
  '"objects"."tenant_id" = "creation_sessions"."tenant_id"',
  '"objects"."ref_id" = "creation_sessions"."id"::text',
  '"runs"."tenant_id" = "creation_sessions"."tenant_id"',
];

it('regression: an agent counts for the session it works in, whether the session is read alone or with another table', () => {
  const alone = new QueryBuilder().select({ running: agentRunning(NOW) }).from(creationSessions);
  const joined = new QueryBuilder().select({ running: agentRunning(NOW) }).from(creationSessions).innerJoin(tenants, eq(tenants.id, creationSessions.tenantId));
  for (const query of [alone, joined]) {
    const { sql } = query.toSQL();
    for (const comparison of COMPARED) expect(sql).toContain(comparison);
  }
});
