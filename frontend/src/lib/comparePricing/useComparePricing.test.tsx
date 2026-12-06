// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pricingContractFixture } from '@/lib/pricingContract.fixture';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/apiClient', () => ({ apiRequest: (...args: unknown[]) => apiRequest(...args), faultMessage: (e: unknown) => String(e) }));
const cardRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/apiPricingClient', () => ({ apiPricingApi: { card: () => cardRequest() } }));

const { useComparePricing } = await import('./useComparePricing');
const { useApiPriceCard } = await import('@/lib/useApiPriceCard');
const { resetPricingContractRequest } = await import('@/lib/pricingContract');
const { invalidateClientCache } = await import('@/infrastructure/http/readThrough');

const CARD = { passThroughFeePct: 7.7, requestFeeCents: 3, volumeTiers: [], savingsSharePct: 33, minimumTopUpCents: 2500, byo: { freeRequestFeeCents: 4, paidRequestFeeCents: 0 } };

beforeEach(() => {
  apiRequest.mockReset();
  cardRequest.mockReset();
  resetPricingContractRequest();
  invalidateClientCache('api-price-card');
  apiRequest.mockResolvedValue(pricingContractFixture());
  cardRequest.mockResolvedValue(CARD);
});

describe('useComparePricing', () => {
  it('loads GET /api/pricing for a subscription scope and never requests the API price card', async () => {
    const { result } = renderHook(() => useComparePricing({ arena: 'builders' }));
    await waitFor(() => expect(result.current.contract).not.toBeNull());
    expect(apiRequest).toHaveBeenCalledWith('/api/pricing', { auth: 'none' });
    expect(cardRequest).not.toHaveBeenCalled();
    expect(result.current.scope?.mode).toBe('plans');
    expect(result.current.card).toBeNull();
  });

  it('loads the API price card for the gateway arena', async () => {
    const { result } = renderHook(() => useComparePricing({ arena: 'gateway' }));
    await waitFor(() => expect(result.current.card).not.toBeNull());
    expect(result.current.scope?.mode).toBe('gateway');
    expect(result.current.card).toEqual(CARD);
  });

  it('hands back no scope for something with no researched price, and never a fallback figure', async () => {
    apiRequest.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useComparePricing({ arena: 'delivery' }));
    expect(result.current.scope).toBeNull();
    await waitFor(() => expect(result.current.error).toBe('offline'));
    expect(result.current.contract).toBeNull();
  });
});

describe('useApiPriceCard enabled flag', () => {
  it('regression: reads nothing while disabled, and still reads by default', async () => {
    const off = renderHook(() => useApiPriceCard(false));
    await Promise.resolve();
    expect(cardRequest).not.toHaveBeenCalled();
    expect(off.result.current.card).toBeNull();

    const on = renderHook(() => useApiPriceCard());
    await waitFor(() => expect(on.result.current.card).toEqual(CARD));
  });
});
