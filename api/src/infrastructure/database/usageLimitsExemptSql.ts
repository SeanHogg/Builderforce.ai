/**
 * The SQL form of `domain/tenant/usageLimitsExempt` — `coalesce(users.usage_limits_exempt,
 * users.is_superadmin)`. THE one spelling every query that resolves the plan usage-limit
 * bypass selects or filters on (the token gate's acting-user read, the tenant
 * exempt-member join, the membership resolver), so SQL and TS can never disagree.
 */
import { sql, type SQL } from 'drizzle-orm';
import { users } from './schema';

export const usageLimitsExemptSql = (): SQL<boolean> =>
  sql<boolean>`coalesce(${users.usageLimitsExempt}, ${users.isSuperadmin})`;
