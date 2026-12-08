// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import type { PublicPricingContract } from './publicPricing';

const loadPublicPricing = vi.fn();
vi.mock('@/lib/publicPricing', () => ({ loadPublicPricing: () => loadPublicPricing() }));

const { usePublicPricing } = await import('./usePublicPricing');

describe('usePublicPricing', () => {
  it('starts empty, then exposes the published contract', async () => {
    const contract = { currency: 'USD', plans: [] } as unknown as PublicPricingContract;
    loadPublicPricing.mockResolvedValueOnce(contract);
    const { result } = renderHook(() => usePublicPricing());
    expect(result.current).toEqual({ pricing: null, error: null });
    await waitFor(() => expect(result.current.pricing).toBe(contract));
    expect(result.current.error).toBeNull();
  });

  it('exposes a load failure instead of inventing a price', async () => {
    loadPublicPricing.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => usePublicPricing());
    await waitFor(() => expect(result.current.error?.message).toBe('offline'));
    expect(result.current.pricing).toBeNull();
  });

  it('ignores a result that arrives after unmount', async () => {
    let resolve: (value: PublicPricingContract) => void = () => {};
    loadPublicPricing.mockReturnValueOnce(new Promise<PublicPricingContract>((r) => { resolve = r; }));
    const { result, unmount } = renderHook(() => usePublicPricing());
    unmount();
    resolve({ currency: 'USD', plans: [] } as unknown as PublicPricingContract);
    await Promise.resolve();
    expect(result.current.pricing).toBeNull();
  });
});
