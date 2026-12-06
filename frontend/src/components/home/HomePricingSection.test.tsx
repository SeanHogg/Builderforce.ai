import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FIXTURE_NUMBERS, pricingContractFixture } from '@/lib/pricingContract.fixture';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
vi.mock('@/lib/useMoneyFormat', () => ({ useMoneyFormat: () => ({ formatCents: (cents: number) => `$${cents / 100}` }) }));
vi.mock('@/lib/apiClient', () => ({ apiRequest: vi.fn(async () => pricingContractFixture()) }));

// The old document still supplies names, prices and links; it must NOT supply the limits.
vi.mock('@/lib/publicPricing', () => ({
  fetchPublicPricing: async () => ({
    currency: 'USD',
    plans: (['free', 'pro', 'teams'] as const).map((id) => ({
      id, name: `${id}-name`, description: `${id}-desc`, monthly: 0, priceSuffix: '', minimumSeats: 1,
      features: ['LEGACY-FEATURE-TEXT'], excluded: [], ctaLabel: `${id}-cta`, ctaHref: `/${id}`, highlighted: id === 'pro',
    })),
  }),
}));

const { HomePricingSection } = await import('./HomePricingSection');

describe('HomePricingSection', () => {
  it('regression: renders each plan\'s limits from the pricing contract, not the plan document\'s feature strings', async () => {
    const { container } = render(<HomePricingSection />);

    await waitFor(() => expect(screen.getByText('pro-name')).toBeInTheDocument());
    await waitFor(() => expect(container).toHaveTextContent(String(FIXTURE_NUMBERS.pro.credits)));

    expect(container).toHaveTextContent(`${FIXTURE_NUMBERS.pro.retentionDays} days`);
    expect(container).toHaveTextContent(`${FIXTURE_NUMBERS.teams.retentionDays} days`);
    expect(container).not.toHaveTextContent('LEGACY-FEATURE-TEXT');
  });
});
