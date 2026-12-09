/**
 * `activePersonMember` — the one "active PERSON member of this workspace" predicate (AUTH-G025):
 * tenant match, active, and never the `service` seat the QA agent holds.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { activePersonMember } from './activePersonMember';

const render = (cond: Parameters<PgDialect['sqlToQuery']>[0]) => new PgDialect().sqlToQuery(cond);

describe('activePersonMember', () => {
  it('matches the tenant, requires an active row, and excludes the service seat', () => {
    const { sql: text, params } = render(activePersonMember(7));
    expect(text).toContain('"tenant_members"."tenant_id" = $1');
    expect(text).toContain('"tenant_members"."is_active" = $2');
    expect(text).toContain('"tenant_members"."seat_kind" <> $3');
    expect(params).toEqual([7, true, 'service']);
  });

  it('takes a correlated SQL expression for a raw subquery (the admin directory member count)', () => {
    const { sql: text, params } = render(activePersonMember(sql`t.id`));
    expect(text).toContain('"tenant_members"."tenant_id" = t.id');
    expect(params).toEqual([true, 'service']);
  });
});

/** Every roster / picker / recommender / recipient list / count that must never see a service seat. */
const CALL_SITES = [
  '../kanban/assignableWorkforce.ts',
  '../kernel/TeamRoster.ts',
  '../metrics/engagement.ts',
  '../metrics/assigneeRecommender.ts',
  '../consumption/memberSpend.ts',
  '../admin/adminTenantDirectory.ts',
  './tenantRecipients.ts',
  '../../presentation/routes/taskRoutes.ts',
  '../../presentation/routes/analyticsRoutes.ts',
  '../../presentation/routes/knowledgeRoutes.ts',
];

describe('regression: the QA service account is excluded everywhere a teammate is listed', () => {
  it.each(CALL_SITES)('%s asks activePersonMember and keeps no private copy of the exemption', (rel) => {
    const src = readFileSync(fileURLToPath(new URL(rel, import.meta.url).href), 'utf8');
    expect(src).toContain('activePersonMember(');
    expect(src).not.toMatch(/ne\(tenantMembers\.seatKind/);
    expect(src).not.toMatch(/tm\.is_active = true/);
  });
});
