/**
 * Typed client for the superadmin WORKSPACE DETAIL API (`/api/admin/tenants/:id/*`): the drawer's
 * overview, billing history, costs and teams, and the refund action. One transport (`adminRequest`);
 * the shapes are the shared `@builderforce/operations-contract`. Members (with roles) reuse the
 * existing `adminApi.tenantMembers` call rather than a second client for the same endpoint.
 */
import { adminRequest } from '@/lib/apiClient';
import type {
  AdminRefundRequest,
  AdminRefundResult,
  TenantBillingHistory,
  TenantMarginReport,
  TenantOverview,
  TenantTeams,
} from '@builderforce/operations-contract';

export type {
  AdminRefundErrorCode,
  AdminRefundRequest,
  AdminRefundResult,
  AiCostChannel,
  BillingHistoryKind,
  BillingHistoryRow,
  RefundReason,
  TenantBillingHistory,
  TenantMarginReport,
  TenantOverview,
  TenantTeams,
  TenantWalletKind,
} from '@builderforce/operations-contract';

const base = (tenantId: number) => `/api/admin/tenants/${tenantId}`;

export const adminTenantDetailApi = {
  overview: (tenantId: number): Promise<TenantOverview> => adminRequest<TenantOverview>(`${base(tenantId)}/overview`),

  billingHistory: (tenantId: number): Promise<TenantBillingHistory> =>
    adminRequest<TenantBillingHistory>(`${base(tenantId)}/billing/history`),

  margin: (tenantId: number, month?: string): Promise<TenantMarginReport> =>
    adminRequest<TenantMarginReport>(`${base(tenantId)}/margin${month ? `?month=${encodeURIComponent(month)}` : ''}`),

  teams: (tenantId: number): Promise<TenantTeams> => adminRequest<TenantTeams>(`${base(tenantId)}/teams`),

  refund: (tenantId: number, body: AdminRefundRequest): Promise<AdminRefundResult> =>
    adminRequest<AdminRefundResult>(`${base(tenantId)}/refunds`, { method: 'POST', body: JSON.stringify(body) }),
};
