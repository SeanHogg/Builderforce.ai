import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

// The pricing document keeps prices only: limits come from PlanLimits via GET /api/pricing.
const DRAFT = {
  currency: 'USD',
  managedAgentHostMonthly: 0,
  plans: (['free', 'pro', 'teams'] as const).map((id) => ({
    id, name: `${id}-name`, description: `${id}-desc`, monthly: 0, yearly: 0, priceSuffix: '', minimumSeats: 1,
    ctaLabel: `${id}-cta`, ctaHref: `/${id}`, highlighted: id === 'pro',
  })),
};

vi.mock('@/lib/adminApi', () => ({
  adminApi: {
    pricing: async () => ({ draft: DRAFT, published: { publishedAt: '2026-12-01T00:00:00.000Z' } }),
    savePricingDraft: vi.fn(),
    publishPricing: vi.fn(),
  },
}));
vi.mock('@/components/admin/adminShared', () => ({
  AdminError: ({ message }: { message: string }) => (message ? <p>{message}</p> : null),
  AdminLoading: () => <p>loading</p>,
  errText: (e: unknown) => String(e),
  useAdminFormat: () => ({ fmtDateTime: (value: string) => value }),
}));
vi.mock('@/lib/publicPricing', () => ({ invalidatePublicPricingRequest: vi.fn() }));

const { default: PricingPanel } = await import('./PricingPanel');

describe('PricingPanel', () => {
  it('regression: renders a plan document without features/excluded and offers no feature-list inputs', async () => {
    render(<PricingPanel />);

    await waitFor(() => expect(screen.getByText('pro-name', { selector: 'h3' })).toBeInTheDocument());

    expect(screen.getAllByLabelText('Monthly')).toHaveLength(DRAFT.plans.length);
    expect(screen.getAllByLabelText('Minimum seats')).toHaveLength(DRAFT.plans.length);
    expect(screen.queryByLabelText(/one per line/i)).toBeNull();
  });
});
