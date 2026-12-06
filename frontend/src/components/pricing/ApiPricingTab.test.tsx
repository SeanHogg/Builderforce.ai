// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const state = vi.hoisted(() => ({ result: { card: null, error: null } as { card: unknown; error: string | null } }));
vi.mock('@/lib/useApiPriceCard', () => ({ useApiPriceCard: () => state.result }));

import { ApiPricingTab } from './ApiPricingTab';
import type { ApiPriceCard } from '@/lib/apiPricingClient';

/** A contract fixture: the shape `GET /api/pricing/api` returns. The figures are test data. */
const CARD: ApiPriceCard = {
  passThroughFeePct: 5.5,
  requestFeeCents: 1,
  volumeTiers: [
    { fromRequests: 0, feeCents: 1, minPctOfVendorCost: 0.5 },
    { fromRequests: 100000, feeCents: 0.5, minPctOfVendorCost: 0.5 },
    { fromRequests: 1000000, feeCents: 0.2, minPctOfVendorCost: 0.5 },
  ],
  savingsSharePct: 25,
  minimumTopUpCents: 1000,
  byo: { freeRequestFeeCents: 1, paidRequestFeeCents: 0 },
};

describe('ApiPricingTab', () => {
  beforeEach(() => { state.result = { card: CARD, error: null }; });

  it('renders every figure from the contract, not from copy', () => {
    render(<ApiPricingTab />);
    expect(screen.getByText(/5\.5/)).toBeTruthy();
    expect(screen.getByText(/25/)).toBeTruthy();
    expect(screen.getAllByText(/\$0\.01/).length).toBeGreaterThan(0);
    expect(screen.getByText(/\$10\.00/)).toBeTruthy();
    const tiers = screen.getByTestId('api-volume-tiers').querySelectorAll('li');
    expect(tiers).toHaveLength(CARD.volumeTiers.length);
    expect(tiers[1].textContent).toMatch(/100.?000/);
    expect(tiers[1].textContent).toContain('$0.005');
    expect(tiers[2].textContent).toContain('$0.002');
  });

  it('states the router can never cost more than the baseline', () => {
    render(<ApiPricingTab />);
    expect(screen.getByText(/never exceeds what your baseline model would have cost/i)).toBeTruthy();
  });

  it('follows a changed contract: a different fee shows a different number', () => {
    state.result = { card: { ...CARD, passThroughFeePct: 7 }, error: null };
    render(<ApiPricingTab />);
    expect(screen.getByText(/7%/)).toBeTruthy();
    expect(screen.queryByText(/5\.5/)).toBeNull();
  });

  it('says so while loading and when the card cannot be read', () => {
    state.result = { card: null, error: null };
    const { unmount } = render(<ApiPricingTab />);
    expect(screen.getByText(/loading the price card/i)).toBeTruthy();
    unmount();
    state.result = { card: null, error: 'boom' };
    render(<ApiPricingTab />);
    expect(screen.getByRole('alert').textContent).toBe('boom');
  });
});
