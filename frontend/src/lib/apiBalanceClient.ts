/**
 * Typed client for the prepaid API wallet (`/api/api-balance`): balance, holds and expiry,
 * top-up checkout, opt-in auto-reload, the monthly statement and the per-call charge lines.
 * Amounts are USD cents, the wallet's minor unit.
 */
import { request } from './builderforceApi';
import type { PrepaidPackCompletion } from './prepaidPacks';

export interface ApiBalance {
  balanceCents: number;
  /** Cents reserved by in-flight calls; released when they settle or after the hold expires. */
  holdsCents: number;
  /** True when paid API calls are refused because the balance is zero or below. */
  blocked: boolean;
  /** The next top-up to expire, or null when nothing is about to. */
  nextExpiry: { at: string; amountCents: number } | null;
  minimumTopUpCents: number;
  maximumTopUpCents: number;
}

/** The owner's rule. Amounts are null until set; an enabled rule needs all three. */
export interface ApiAutoReloadRule {
  enabled: boolean;
  thresholdCents: number | null;
  reloadCents: number | null;
  monthlyCeilingCents: number | null;
}

export interface ApiAutoReload extends ApiAutoReloadRule {
  /** A card is saved by the first top-up; auto-reload cannot run without one. */
  hasSavedCard: boolean;
  /** Why the platform switched the rule off (`card_declined`), or null. */
  disabledReason: string | null;
}

/** A charge reason from the ledger: `tokens`, `request_fee`, `byo_service_fee`, `savings_share`, `container_minutes`, or `other`. */
export type ApiChargeReason = string;

export interface ApiStatement {
  /** `YYYY-MM` (UTC). */
  month: string;
  openingCents: number;
  topUpsCents: number;
  /** Negative or zero: money returned to the buyer. */
  refundsCents: number;
  debits: Array<{ reason: ApiChargeReason; amountCents: number }>;
  closingCents: number;
}

export interface ApiChargeLine {
  wallet: 'api_usd';
  reason: ApiChargeReason;
  amountCents: number;
}

export interface ApiCharge {
  id: string;
  createdAt: string;
  model: string;
  promptTokens: number;
  completionTokens: number;
  /** What the vendor billed, in cents; null when only an estimate exists. */
  billedCostCents: number | null;
  lines: ApiChargeLine[];
}

export interface ApiChargesPage {
  charges: ApiCharge[];
  page: number;
  limit: number;
  total: number;
}

export const apiBalanceApi = {
  balance: (): Promise<ApiBalance> => request<ApiBalance>('/api/api-balance'),

  /** Starts a Stripe Checkout for a top-up; the caller redirects to `url`. */
  topUp: (amountCents: number): Promise<{ url: string }> =>
    request<{ url: string }>('/api/api-balance/top-up', { method: 'POST', body: JSON.stringify({ amountCents }) }),

  /** Settles the session Stripe redirected back with. Idempotent server-side. */
  completeTopUp: (sessionId: string): Promise<PrepaidPackCompletion> =>
    request<PrepaidPackCompletion>('/api/api-balance/top-up/complete', { method: 'POST', body: JSON.stringify({ sessionId }) }),

  autoReload: (): Promise<ApiAutoReload> => request<ApiAutoReload>('/api/api-balance/auto-reload'),

  saveAutoReload: (settings: ApiAutoReloadRule): Promise<ApiAutoReload> =>
    request<ApiAutoReload>('/api/api-balance/auto-reload', { method: 'PUT', body: JSON.stringify(settings) }),

  statement: (month?: string): Promise<ApiStatement> =>
    request<ApiStatement>(`/api/api-balance/statement${month ? `?month=${encodeURIComponent(month)}` : ''}`),

  charges: (params: { page?: number; limit?: number } = {}): Promise<ApiChargesPage> => {
    const q = new URLSearchParams();
    if (params.page != null) q.set('page', String(params.page));
    if (params.limit != null) q.set('limit', String(params.limit));
    const suffix = q.toString();
    return request<ApiChargesPage>(`/api/api-balance/charges${suffix ? `?${suffix}` : ''}`);
  },
};
