/**
 * Superadmin DIRECTORIES client — workspaces, users and the Managed AgentHost queue.
 * Mirrors `api/src/application/admin/admin{Tenant,User}Directory.ts` and
 * `managedAgentHostQueue.ts`; spread into `adminApi` (like `adminTenantKeysApi`) so
 * callers keep `adminApi.tenants()` / `adminApi.users()`.
 */

import type { PlanTier } from '@builderforce/spend-contract';
import { adminRequest } from './apiClient';
import { adminQuery, adminSend } from './adminHttp';
import type { ManagedAgentHostRequest, ManagedAgentHostStatus } from './billingApi';

/** The canonical plan picture the API derives (never re-derive "paid" from `plan` here). */
export interface AdminPlanState {
  /** The plan served right now (trial and billing status applied). */
  effectivePlan: PlanTier;
  /** A real, active paid subscription — a trial or demo workspace is not paid. */
  isPaid: boolean;
  isTrialing: boolean;
  trialEndsAt: string | null;
  /** Still on the frozen pre-change plan limits. */
  legacyLimits: boolean;
}

export interface AdminUser {
  id: string;
  email: string;
  username: string | null;
  displayName: string | null;
  isSuperadmin: boolean;
  createdAt: string;
  /** Which shell the account is. Only 'standard' (builder) gets a workspace. */
  accountType: 'standard' | 'freelancer' | 'sales';
  tenantCount: number;
  /** Highest effective plan across the user's active workspaces (absent on a roster-built row). */
  highestPlan?: PlanTier;
  hasPaidWorkspace?: boolean;
  /** Stored plan-limits setting: null = default (exempt iff superadmin), true = exempt, false = enforced. */
  usageLimitsExempt?: boolean | null;
  /** The server's effective verdict — no plan usage limits and no upgrade walls when true. */
  limitsExempt?: boolean;
}

export interface AdminTenant extends AdminPlanState {
  id: number;
  name: string;
  slug: string;
  status: string;
  plan: PlanTier;
  billingStatus: string;
  billingCycle: 'monthly' | 'yearly' | null;
  billingEmail: string | null;
  billingUpdatedAt: string | null;
  seatCount: number | null;
  createdAt: string;
  memberCount: number;
  agentHostCount: number;
  /**
   * Superadmin override for the daily token cap.
   *   null → use plan default
   *   -1   → unlimited
   *   >= 0 → use this value
   */
  tenantUsageOverride: number | null;
  /** Superadmin grant of premium routing — when true the LLM proxy uses the
   *  premium model pool (top PREMIUM-tier models) and the extended per-vendor
   *  timeout regardless of plan/billingStatus. */
  premiumOverride: boolean;
  /** The Managed AgentHost add-on status, or 'none'. */
  managedAgentHost: ManagedAgentHostStatus | 'none';
  /** Prepaid API wallet, whole US cents. */
  apiWalletBalanceCents: number;
  /** AI credits wallet, whole credits. */
  aiCreditsBalance: number;
  discountCode: string | null;
  discountPercentOff: number | null;
  discountDurationYears: number | null;
  discountStatus: 'pending' | 'redeemed' | null;
  discountAppliedAt: string | null;
}

/** Search + paging for a directory. Omitted = the server default (first 500 rows). */
export interface AdminDirectoryQuery {
  q?: string;
  limit?: number;
  offset?: number;
}

export interface AdminDirectoryPage<T> {
  rows: T[];
  /** Rows matching the search, across all pages. */
  total: number;
}

/** One request in the operator's Managed AgentHost queue, with its workspace and add-on. */
export interface AdminManagedAgentHostRequest extends ManagedAgentHostRequest {
  tenantId: number;
  tenantName: string | null;
  updatedAt: string;
  entitlementStatus: ManagedAgentHostStatus | 'none';
  entitlementQuantity: number;
  monthlyCents: number | null;
}

export type ManagedAgentHostRequestStatus = ManagedAgentHostRequest['status'];

function directoryPath(base: string, query: AdminDirectoryQuery): string {
  return `${base}${adminQuery({ q: query.q?.trim(), limit: query.limit, offset: query.offset }, ['limit'])}`;
}

async function tenantsPage(query: AdminDirectoryQuery = {}): Promise<AdminDirectoryPage<AdminTenant>> {
  const res = await adminRequest<{ tenants?: AdminTenant[]; total?: number }>(directoryPath('/api/admin/tenants', query));
  const rows = res.tenants ?? [];
  return { rows, total: res.total ?? rows.length };
}

async function usersPage(query: AdminDirectoryQuery = {}): Promise<AdminDirectoryPage<AdminUser>> {
  const res = await adminRequest<{ users?: AdminUser[]; total?: number }>(directoryPath('/api/admin/users', query));
  const rows = res.users ?? [];
  return { rows, total: res.total ?? rows.length };
}

export const adminDirectoryApi = {
  tenantsPage,
  usersPage,
  /** The first page of workspaces, as a plain list (pickers and roll-ups). */
  async tenants(query: AdminDirectoryQuery = {}): Promise<AdminTenant[]> {
    return (await tenantsPage(query)).rows;
  },
  async users(query: AdminDirectoryQuery = {}): Promise<AdminUser[]> {
    return (await usersPage(query)).rows;
  },
  async managedAgentHosts(status?: ManagedAgentHostRequestStatus): Promise<AdminManagedAgentHostRequest[]> {
    const res = await adminRequest<{ requests?: AdminManagedAgentHostRequest[] }>(`/api/admin/managed-agent-hosts${adminQuery({ status })}`);
    return res.requests ?? [];
  },
  /** Move a request along the provisioning path; `active` needs the provisioned AgentHost id. */
  async updateManagedAgentHost(id: number, body: { status: ManagedAgentHostRequestStatus; agentHostId?: number | null }): Promise<ManagedAgentHostRequest> {
    const res = await adminSend<{ request: ManagedAgentHostRequest }>('PATCH', `/api/admin/managed-agent-hosts/${id}`, body);
    return res.request;
  },
};
