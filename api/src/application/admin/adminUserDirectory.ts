/**
 * The superadmin USER DIRECTORY (`GET /api/admin/users`): one page of accounts with
 * their workspace count and their best workspace's plan — the highest effective plan
 * across their active memberships and whether any of them is paid, read through the
 * same canonical projection the workspace directory uses ({@link highestWorkspacePlan}).
 */
import { sql } from 'drizzle-orm';
import { QA_AGENT_ACCOUNT_TYPE } from '../../domain/tenant/serviceAccount';
import type { PlanTier } from '@builderforce/spend-contract';
import type { Db } from '../../infrastructure/database/connection';
import { rowsOf } from '../../infrastructure/database/resultRows';
import { searchClause, withTotal, type AdminDirectoryPage, type AdminDirectoryResult } from './adminDirectoryPage';
import { highestWorkspacePlan, type TenantBillingRow } from './adminTenantBilling';
import { isUsageLimitsExempt } from '../../domain/tenant/usageLimitsExempt';

interface UserDirectoryRow {
  id: string;
  email: string;
  username: string | null;
  displayName: string | null;
  isSuperadmin: boolean;
  /** The admin-set plan usage-limit override (`users.usage_limits_exempt`): null = default. */
  usageLimitsExempt: boolean | null;
  createdAt: string;
  accountType: string;
  tenantCount: number;
  workspaces: TenantBillingRow[] | null;
  totalCount?: number;
}

export type AdminUserEntry = Omit<UserDirectoryRow, 'workspaces' | 'totalCount'> & {
  /** The highest effective plan across the user's active workspaces (free with none). */
  highestPlan: PlanTier;
  /** True when at least one of those workspaces is a real, active paid subscription. */
  hasPaidWorkspace: boolean;
  /** The EFFECTIVE usage-limit exemption (`domain/tenant/usageLimitsExempt`). */
  limitsExempt: boolean;
};

export function toAdminUserEntry(row: Omit<UserDirectoryRow, 'totalCount'>, now: Date = new Date()): AdminUserEntry {
  const { workspaces, ...rest } = row;
  const usageLimitsExempt = rest.usageLimitsExempt ?? null;
  return {
    ...rest,
    usageLimitsExempt,
    limitsExempt: isUsageLimitsExempt({ isSuperadmin: rest.isSuperadmin === true, usageLimitsExempt }),
    ...highestWorkspacePlan(workspaces ?? [], now),
  };
}

export async function listAdminUsers(
  db: Db,
  page: AdminDirectoryPage,
  now: Date = new Date(),
): Promise<AdminDirectoryResult<AdminUserEntry>> {
  const search = searchClause(page, (pattern) => sql`(
    u.email ILIKE ${pattern} OR u.username ILIKE ${pattern} OR u.display_name ILIKE ${pattern} OR u.id::text ILIKE ${pattern}
  )`);
  const result = await db.execute(sql`
    SELECT
      u.id,
      u.email,
      u.username,
      u.display_name  AS "displayName",
      u.is_superadmin AS "isSuperadmin",
      u.usage_limits_exempt AS "usageLimitsExempt",
      u.created_at    AS "createdAt",
      -- Which shell the account is: only a builder ('standard') is provisioned a
      -- workspace, so without this a hired/sales account's legitimate zero reads
      -- identically to a broken builder's.
      u.account_type  AS "accountType",
      COUNT(DISTINCT tm.tenant_id)::int AS "tenantCount",
      json_agg(json_build_object(
        'plan', t.plan, 'billingStatus', t.billing_status, 'trialEndsAt', t.trial_ends_at, 'isDemo', t.is_demo
      )) FILTER (WHERE t.id IS NOT NULL) AS "workspaces",
      COUNT(*) OVER ()::int AS "totalCount"
    FROM users u
    LEFT JOIN tenant_members tm ON tm.user_id = u.id AND tm.is_active = true
    LEFT JOIN tenants t ON t.id = tm.tenant_id
    WHERE ${search}
      -- the platform-minted QA agent identity (AUTH-G025) is a service account, never a person to administer
      AND u.account_type IS DISTINCT FROM ${QA_AGENT_ACCOUNT_TYPE}
    GROUP BY u.id, u.email, u.username, u.display_name, u.is_superadmin, u.usage_limits_exempt, u.created_at, u.account_type
    ORDER BY u.created_at DESC
    LIMIT ${page.limit} OFFSET ${page.offset}
  `);
  const { rows, total } = withTotal(rowsOf<UserDirectoryRow>(result));
  return { total, rows: rows.map((row) => toAdminUserEntry(row, now)) };
}
