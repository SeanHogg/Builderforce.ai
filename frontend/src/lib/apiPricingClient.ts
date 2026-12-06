/**
 * Typed client for the public Builderforce API price card (`GET /api/pricing/api`).
 *
 * The card is DATA owned by the API's `apiPriceCard` module; this file only types it.
 * Nothing on the client states a price — every figure a page shows comes from here.
 */
import { request } from './builderforceApi';

export interface ApiVolumeTier {
  /** Requests in a calendar month at which this tier starts. */
  fromRequests: number;
  /** Per-request fee from this tier on, in cents (fractions allowed). */
  feeCents: number;
  /** The fee is never below this share of the call's vendor cost. */
  minPctOfVendorCost: number;
}

export interface ApiPriceCard {
  passThroughFeePct: number;
  requestFeeCents: number;
  volumeTiers: ApiVolumeTier[];
  savingsSharePct: number;
  minimumTopUpCents: number;
  byo: { freeRequestFeeCents: number; paidRequestFeeCents: number };
}

export const apiPricingApi = {
  card: (): Promise<ApiPriceCard> => request<ApiPriceCard>('/api/pricing/api'),
};
