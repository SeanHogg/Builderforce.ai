// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pricingContractFixture } from './pricingContract.fixture';

const apiRequest = vi.fn();
vi.mock('./apiClient', () => ({ apiRequest: (...args: unknown[]) => apiRequest(...args) }));

const { usePricingContract } = await import('./usePricingContract');
const { fetchPricingContract, resetPricingContractRequest } = await import('./pricingContract');

beforeEach(() => {
  apiRequest.mockReset();
  resetPricingContractRequest();
});

describe('usePricingContract', () => {
  it('loads GET /api/pricing without auth and hands back the contract', async () => {
    apiRequest.mockResolvedValue(pricingContractFixture());
    const { result } = renderHook(() => usePricingContract());

    await waitFor(() => expect(result.current.contract).not.toBeNull());
    expect(apiRequest).toHaveBeenCalledWith('/api/pricing', { auth: 'none' });
    expect(result.current.error).toBeNull();
    expect(result.current.contract!.plans.map((plan) => plan.tier)).toEqual(['free', 'pro', 'teams']);
  });

  it('hands back the failure reason and never a fallback table', async () => {
    apiRequest.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => usePricingContract());

    await waitFor(() => expect(result.current.error).toBe('offline'));
    expect(result.current.contract).toBeNull();
  });

  it('shares one request between callers, and retries after a failure', async () => {
    apiRequest.mockResolvedValue(pricingContractFixture());
    await Promise.all([fetchPricingContract(), fetchPricingContract()]);
    expect(apiRequest).toHaveBeenCalledTimes(1);

    resetPricingContractRequest();
    apiRequest.mockReset();
    apiRequest.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(pricingContractFixture());
    await expect(fetchPricingContract()).rejects.toThrow('boom');
    await expect(fetchPricingContract()).resolves.toBeDefined();
    expect(apiRequest).toHaveBeenCalledTimes(2);
  });
});
