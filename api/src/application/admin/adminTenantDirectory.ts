/**
 * The superadmin WORKSPACE DIRECTORY (`GET /api/admin/tenants`): one page of
 * workspaces with their plan read through the canonical domain rules
 * ({@link tenantBillingState}) and their two prepaid balances read in one batch
 * ({@link tenantWalletBalances}) — never a SQL `CASE` re-deriving "paid".
 *
 * The response keeps every field the list always carried and adds the billing
 * picture an operator needs to tell a paying Teams workspace from a trial.
 */
import { sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { rowsOf } from '../../infrastructure/database/resultRows';
import { AI_CREDITS, API_USD } from '../kernel/denominations';
import { tenantWalletBalances } from '../kernel/tenantBalances';
import { MANAGED_AGENT_HOST_FEATURE } from '../tenant/managedAgentHostSubscription';
import { activePersonMember } from '../tenant/activePersonMember';
import { searchClause, withTotal, type AdminDirectoryPage, type AdminDirectoryResult } from './adminDirectoryPage';
import { tenantBillingState, type TenantBillingState } from './adminTenantBilling';

interface TenantDirectoryRow {
  id: number;
  name: string;
  slug: string;
  status: string;
  plan: string;
  billingStatus: string;
  billingCycle: string | null;
  billingEmail: string | null;
  billingUpdatedAt: string | null;
  externalCustomerId: string | null;
  externalSubscriptionId: string | null;
  tenantUsageOverride: number | null;
  premiumOverride: boolean;
  seatCount: number | null;
  trialEndsAt: string | Date | null;
  isDemo: boolean;
  limitsEffectiveFrom: string | Date | null;
  planChangeNotifiedAt: string | Date | null;
  managedAgentHostStatus: string | null;
  discountCode: string | null;
  discountPercentOff: number | null;
  discountDurationYears: number | null;
  discountStatus: string | null;
  discountAppliedAt: string | null;
  createdAt: string;
  memberCount: number;
  agentHostCount: number;
  totalCount?: number;
}

export type AdminTenantEntry =
  Omit<TenantDirectoryRow, 'totalCount' | 'isDemo' | 'limitsEffectiveFrom' | 'planChangeNotifiedAt' | 'trialEndsAt' | 'managedAgentHostStatus'>
  & TenantBillingState
  & {
    /** The Managed AgentHost add-on: its entitlement status (`active`, `past_due`, `cancelled`) or `none`. */
    managedAgentHost: string;
    /** Prepaid API wallet (`api_usd`), whole US cents. */
    apiWalletBalanceCents: number;
    /** In-app AI credits wallet, whole credits. */
    aiCreditsBalance: number;
  };

/** Pure projection of one row plus its balances: the canonical plan rules, then the wallets. */
export function toAdminTenantEntry(
  row: Omit<TenantDirectoryRow, 'totalCount'>,
  balances: { apiWalletBalanceCents: number; aiCreditsBalance: number },
  now: Date = new Date(),
): AdminTenantEntry {
  const { isDemo: _demo, limitsEffectiveFrom: _from, planChangeNotifiedAt: _notified, trialEndsAt: _trial, managedAgentHostStatus, ...rest } = row;
  return {
    ...rest,
    ...tenantBillingState(row, now),
    managedAgentHost: managedAgentHostStatus ?? 'none',
    ...balances,
  };
}

export async function listAdminTenants(
  db: Db,
  page: AdminDirectoryPage,
  now: Date = new Date(),
): Promise<AdminDirectoryResult<AdminTenantEntry>> {
  const search = searchClause(page, (pattern, q) => sql`(
    t.name ILIKE ${pattern} OR t.slug ILIKE ${pattern} OR t.billing_email ILIKE ${pattern} OR t.id::text = ${q}
    OR EXISTS (
      SELECT 1 FROM tenant_members sm JOIN users su ON su.id = sm.user_id
      WHERE sm.tenant_id = t.id AND su.email ILIKE ${pattern}
    )
  )`);
  const result = await db.execute(sql`
    SELECT
      t.id, t.name, t.slug, t.status, t.plan,
      t.billing_status AS "billingStatus",
      t.billing_cycle AS "billingCycle",
      t.billing_email AS "billingEmail",
      t.billing_updated_at AS "billingUpdatedAt",
      t.external_customer_id AS "externalCustomerId",
      t.external_subscription_id AS "externalSubscriptionId",
      t.token_daily_limit_override AS "tenantUsageOverride",
      t.premium_override AS "premiumOverride",
      t.seat_count AS "seatCount",
      t.trial_ends_at AS "trialEndsAt",
      t.is_demo AS "isDemo",
      t.limits_effective_from AS "limitsEffectiveFrom",
      t.plan_change_notified_at AS "planChangeNotifiedAt",
      t.created_at AS "createdAt",
      (SELECT s.value->>'status' FROM settings s
        WHERE s.tenant_id = t.id AND s.scope = 'tenant' AND s.scope_ref = '' AND s.feature = ${MANAGED_AGENT_HOST_FEATURE}
        LIMIT 1) AS "managedAgentHostStatus",
      (SELECT COUNT(DISTINCT tenant_members.user_id)::int FROM tenant_members WHERE ${activePersonMember(sql`t.id`)}) AS "memberCount",
      (SELECT COUNT(*)::int FROM agent_hosts ah WHERE ah.tenant_id = t.id) AS "agentHostCount",
      d.code AS "discountCode",
      d.percent_off AS "discountPercentOff",
      d.duration_years AS "discountDurationYears",
      d.status AS "discountStatus",
      d.applied_at AS "discountAppliedAt",
      COUNT(*) OVER ()::int AS "totalCount"
    FROM tenants t
    LEFT JOIN LATERAL (
      SELECT dc.code, dc.percent_off, dc.duration_years, dr.status, dr.applied_at
      FROM discount_redemptions dr
      JOIN discount_codes dc ON dc.id = dr.discount_code_id
      WHERE dr.tenant_id = t.id
      ORDER BY dr.applied_at DESC
      LIMIT 1
    ) d ON true
    WHERE ${search}
    ORDER BY t.created_at DESC
    LIMIT ${page.limit} OFFSET ${page.offset}
  `);
  const { rows, total } = withTotal(rowsOf<TenantDirectoryRow>(result));
  const balances = await tenantWalletBalances(db, [API_USD, AI_CREDITS], rows.map((row) => Number(row.id)), now);
  return {
    total,
    rows: rows.map((row) => toAdminTenantEntry(row, {
      apiWalletBalanceCents: balances.get(API_USD)?.get(Number(row.id)) ?? 0,
      aiCreditsBalance: balances.get(AI_CREDITS)?.get(Number(row.id)) ?? 0,
    }, now)),
  };
}
