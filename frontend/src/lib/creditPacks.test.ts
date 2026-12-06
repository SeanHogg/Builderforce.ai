import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/apiClient', () => ({ apiRequest }));

import { completeCreditPack, fetchCreditPacks, startCreditPackCheckout } from './creditPacks';

describe('credit pack client', () => {
  beforeEach(() => { apiRequest.mockReset(); });

  it('regression: the pack list is read from /api/credits/packs, not the Spawn price list', async () => {
    apiRequest.mockResolvedValue({ packs: [{ id: 'credits-10', amountCents: 1000, units: 1000 }] });
    await expect(fetchCreditPacks()).resolves.toEqual([{ id: 'credits-10', amountCents: 1000, units: 1000 }]);
    expect(apiRequest).toHaveBeenCalledWith('/api/credits/packs', expect.objectContaining({ auth: 'tenant' }));
  });

  it('regression: buying a pack POSTs only the pack id to /api/credits/packs and returns the checkout URL', async () => {
    apiRequest.mockResolvedValue({ checkoutUrl: 'https://checkout.example/s', sessionId: 'cs_1' });
    await expect(startCreditPackCheckout('credits-20')).resolves.toBe('https://checkout.example/s');
    const [path, options] = apiRequest.mock.calls[0]!;
    expect(path).toBe('/api/credits/packs');
    expect(options).toMatchObject({ method: 'POST', auth: 'tenant' });
    expect(JSON.parse(options.body)).toEqual({ packId: 'credits-20' });
  });

  it('settles a returned checkout at /api/credits/packs/complete', async () => {
    apiRequest.mockResolvedValue({ applied: true, credited: 2000, balance: 2500 });
    await expect(completeCreditPack('cs_9')).resolves.toEqual({ applied: true, credited: 2000, balance: 2500 });
    const [path, options] = apiRequest.mock.calls[0]!;
    expect(path).toBe('/api/credits/packs/complete');
    expect(JSON.parse(options.body)).toEqual({ sessionId: 'cs_9' });
  });
});
