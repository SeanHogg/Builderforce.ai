/**
 * Admin (superadmin) API client for api.builderforce.ai.
 * All requests use the Web JWT (not tenant token). Requires user.isSuperadmin and WebJWT with sa: true.
 *
 * Types live in `adminApiTypes*` (re-exported below); the method object is the platform
 * / operations half, with the marketing, access, LLM, directory and tenant-key halves
 * spread in from their own modules. HTTP shapes come from `adminHttp`.
 */

import { adminRequest } from './apiClient';
import type { FeedbackQueue, FeedbackStatus } from './feedbackApi';
import type { PublicPricingContract } from './publicPricing';
import { adminQuery, adminSend, withQueryParam } from './adminHttp';
import type {
  AdminDiscountCode, AdminEmailDeliveryFailurePage, AdminCreationSession, AdminErrorFilters, AdminErrorPage,
  AdminHealth, AdminOutcomeRollup, AdminPlatformRollup, AdminPricingDocument, AdminSuspectAccount, AdminSystemHealth,
} from './adminApiTypes';
import type { TenantMember } from './adminApiTypesAccess';
import { adminTenantKeysApi } from './adminTenantKeysApi';
import { adminLlmApi } from './adminLlmApi';
import { adminDirectoryApi } from './adminDirectoryApi';
import { adminMarketingApi } from './adminMarketingApi';
import { adminAccessApi } from './adminAccessApi';
import { adminProofConsoleApi } from './adminProofConsoleApi';
import { adminFeatureDemandApi } from './adminFeatureDemandApi';

export type * from './adminProofConsoleApi';
export type * from './adminFeatureDemandApi';

export type * from './adminApiTypes';

export const adminApi = {
  async pricing(): Promise<{ draft: AdminPricingDocument; published: PublicPricingContract }> {
    return adminRequest('/api/admin/pricing');
  },
  async savePricingDraft(draft: AdminPricingDocument): Promise<{ draft: AdminPricingDocument }> {
    return adminSend('PUT', '/api/admin/pricing/draft', draft);
  },
  async publishPricing(): Promise<{ published: PublicPricingContract }> {
    return adminSend('POST', '/api/admin/pricing/publish', {});
  },

  /**
   * Cross-tenant product feedback — the dogfooding inbox. Returns the SAME row
   * shape as the tenant-side queue (`feedbackApi.queue`), so both render through
   * one <FeedbackTriage> component.
   */
  async feedback(params: { tenantId?: number | null; status?: FeedbackStatus | null; limit?: number } = {}): Promise<FeedbackQueue> {
    // The original sent `tenantId` whenever it was not null (even 0); status/limit were truthy-only.
    const qs = withQueryParam(adminQuery({ ...params, tenantId: undefined }), 'tenantId', params.tenantId);
    return adminRequest<FeedbackQueue>(`/api/admin/feedback${qs}`);
  },
  /** Superadmin review — runs through the same engine as tenant-side triage. */
  async reviewFeedback(id: string, tenantId: number, decision: 'approved' | 'declined'): Promise<{ ok: true; taskId: number | null }> {
    return adminSend('POST', `/api/admin/feedback/${id}/review`, { tenantId, decision });
  },

  async creationSessions(): Promise<AdminCreationSession[]> {
    const res = await adminRequest<{ sessions: AdminCreationSession[] }>('/api/admin/creation-sessions');
    return res.sessions;
  },

  async outcomeMetrics(filters: { days?: number; tenantId?: number; projectId?: number } = {}): Promise<AdminOutcomeRollup> {
    return adminRequest<AdminOutcomeRollup>(`/api/admin/outcome-metrics${adminQuery(filters)}`);
  },

  /**
   * Accounts the signup OTP gate never tested (migration 0285 backfilled every
   * pre-existing account as verified). Review surface, not an auto-purge.
   */
  async suspectAccounts(): Promise<{ accounts: AdminSuspectAccount[] }> {
    return adminRequest<{ accounts: AdminSuspectAccount[] }>('/api/admin/accounts/suspect');
  },
  /** Clear the backfilled verification stamp, so the address must be proven again. */
  async revokeSuspectAccounts(userIds: string[]): Promise<{ revoked: number }> {
    return adminSend('POST', '/api/admin/accounts/suspect/revoke', { userIds });
  },

  async tenantMembers(tenantId: number): Promise<TenantMember[]> {
    const res = await adminRequest<{ members: TenantMember[] }>(`/api/admin/tenants/${tenantId}/members`);
    return res.members;
  },

  /**
   * Set / clear the superadmin override on the daily token cap.
   *   null → revert to plan default
   *   -1   → unlimited
   *   >= 0 → use this value as the daily token cap
   */
  async setTenantTokenLimitOverride(tenantId: number, tenantUsageOverride: number | null): Promise<{ id: number; tenantUsageOverride: number | null }> {
    return adminSend('PATCH', `/api/admin/tenants/${tenantId}/token-limit-override`, { tenantUsageOverride });
  },

  /**
   * Set / clear the superadmin premium-routing override.
   *   true  → tenant routes through PREMIUM-tier models + extended vendor timeout
   *   false → tenant routes through their plan default
   */
  async setTenantPremiumOverride(tenantId: number, premiumOverride: boolean): Promise<{ id: number; premiumOverride: boolean }> {
    return adminSend('PATCH', `/api/admin/tenants/${tenantId}/premium-override`, { premiumOverride });
  },

  async health(): Promise<AdminHealth> {
    return adminRequest<AdminHealth>('/api/admin/health');
  },
  async systemHealth(): Promise<AdminSystemHealth> {
    return adminRequest<AdminSystemHealth>('/api/admin/system-health');
  },
  async systemMaintenance(input: {
    action: 'purge_expired' | 'vacuum_analyze';
    target?: 'primary' | 'transactional';
    table?: string;
  }): Promise<{ ok: boolean }> {
    return adminSend('POST', '/api/admin/system-health/maintenance', input);
  },

  async discountCodes(): Promise<AdminDiscountCode[]> {
    const res = await adminRequest<{ discountCodes: AdminDiscountCode[] }>('/api/admin/discount-codes');
    return res.discountCodes ?? [];
  },
  async createDiscountCode(input: Omit<AdminDiscountCode, 'id' | 'redemptionCount' | 'redeemedCount' | 'createdAt' | 'updatedAt'>): Promise<AdminDiscountCode> {
    const res = await adminSend<{ discountCode: AdminDiscountCode }>('POST', '/api/admin/discount-codes', input);
    return res.discountCode;
  },
  async updateDiscountCode(id: string, input: Partial<Pick<AdminDiscountCode, 'code' | 'percentOff' | 'applicablePlan' | 'billingCycle' | 'durationYears' | 'isActive'>>): Promise<AdminDiscountCode> {
    const res = await adminSend<{ discountCode: AdminDiscountCode }>('PATCH', `/api/admin/discount-codes/${id}`, input);
    return res.discountCode;
  },

  /** Filtered page of the platform error log, plus its answer-first rollup. */
  async errors(filters: AdminErrorFilters = {}): Promise<AdminErrorPage> {
    // `handled: false` (unhandled errors only) is meaningful, so it is appended explicitly.
    const qs = withQueryParam(adminQuery({ ...filters, handled: undefined }), 'handled', filters.handled);
    return adminRequest<AdminErrorPage>(`/api/admin/errors${qs}`);
  },

  /** Provider-rejected outbound mail, newest first. */
  async emailDeliveryFailures(params: { q?: string; deliveryType?: string; limit?: number; offset?: number } = {}): Promise<AdminEmailDeliveryFailurePage> {
    return adminRequest<AdminEmailDeliveryFailurePage>(`/api/admin/email-delivery-failures${adminQuery(params)}`);
  },

  /** Platform-wide historical trends (growth / LLM usage / errors) for the
   *  superadmin Health/Usage charts. */
  async platformRollup(days = 30): Promise<AdminPlatformRollup> {
    return adminRequest<AdminPlatformRollup>(`/api/admin/platform-rollup${adminQuery({ days })}`);
  },

  ...adminMarketingApi,
  ...adminAccessApi,
  ...adminTenantKeysApi,
  ...adminLlmApi,
  ...adminDirectoryApi,
  ...adminProofConsoleApi,
  ...adminFeatureDemandApi,
};
