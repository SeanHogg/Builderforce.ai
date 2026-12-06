import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPETITOR_PRICING } from '@builderforce/compare-pricing';
import { FIXTURE_NUMBERS, pricingContractFixture } from '@/lib/pricingContract.fixture';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const live = vi.hoisted(() => ({ contract: null as unknown, card: null as unknown, cardRequested: false }));
vi.mock('@/lib/usePricingContract', () => ({ usePricingContract: () => ({ contract: live.contract, error: null }) }));
vi.mock('@/lib/useApiPriceCard', () => ({
  useApiPriceCard: (enabled = true) => {
    if (enabled) live.cardRequested = true;
    return { card: enabled ? live.card : null, error: null };
  },
}));

const { default: ComparePricing } = await import('./ComparePricing');

const CARD = { passThroughFeePct: 7.7, requestFeeCents: 3, volumeTiers: [], savingsSharePct: 33, minimumTopUpCents: 2500, byo: { freeRequestFeeCents: 4, paidRequestFeeCents: 0 } };
const lovable = COMPETITOR_PRICING.find((row) => row.key === 'lovable')!;

beforeEach(() => {
  live.contract = pricingContractFixture();
  live.card = CARD;
  live.cardRequested = false;
});

describe('ComparePricing', () => {
  it('renders one vendor against Builderforce for a leaf page', () => {
    render(<ComparePricing competitor="lovable" />);
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Price', 'Builderforce.ai', 'Lovable']);
    const entry = screen.getByRole('rowheader', { name: 'Entry price' }).closest('tr') as HTMLElement;
    // The vendor's number is the bundled row's, formatted for the locale.
    expect(entry).toHaveTextContent(`$${lovable.entryMonthlyUsd}`);
  });

  it('reads the Builderforce column from the pricing contract, so a plan change needs no edit here', () => {
    render(<ComparePricing competitor="lovable" />);
    const entry = screen.getByRole('rowheader', { name: 'Entry price' }).closest('tr') as HTMLElement;
    expect(entry).toHaveTextContent('$17.17');
    expect(screen.getByRole('rowheader', { name: 'What is included' }).closest('tr')).toHaveTextContent(String(FIXTURE_NUMBERS.pro.credits));
  });

  it('regression: a changed contract changes the Builderforce cell', () => {
    const changed = pricingContractFixture();
    changed.plans.find((plan) => plan.tier === 'pro')!.prices.monthlyCents = 4242;
    live.contract = changed;
    render(<ComparePricing competitor="lovable" />);
    expect(screen.getByRole('rowheader', { name: 'Entry price' }).closest('tr')).toHaveTextContent('$42.42');
  });

  it('puts "Prices checked {date}" and the vendor source on each vendor cell', () => {
    render(<ComparePricing competitor="lovable" />);
    const links = screen.getAllByRole('link', { name: /Lovable/ });
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link).toHaveAttribute('href', lovable.source);
      expect(link.parentElement).toHaveTextContent(/Prices checked/);
    }
    // 2026-12-05 is a calendar date: it must render as that day in any zone.
    expect(links[0]!.parentElement).toHaveTextContent(/5/);
  });

  it('renders an arena as one column per priced vendor, the same table a leaf shows', () => {
    render(<ComparePricing arena="builders" />);
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(
      ['Price', 'Builderforce.ai', 'Lovable', 'Replit', 'v0', 'Bolt', 'Base44'],
    );
  });

  it('splits Cursor and Windsurf into two columns in the coding-agents arena', () => {
    render(<ComparePricing arena="agentic" />);
    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent);
    expect(headers).toContain('Cursor');
    expect(headers).toContain('Windsurf');
  });

  it('reads the API price card for the gateway arena and not for a subscription arena', () => {
    render(<ComparePricing arena="gateway" competitor="requesty" />);
    expect(live.cardRequested).toBe(true);
    expect(screen.getByRole('rowheader', { name: 'Fee on tokens' }).closest('tr')).toHaveTextContent('7.7%');

    live.cardRequested = false;
    render(<ComparePricing arena="builders" />);
    expect(live.cardRequested).toBe(false);
  });

  it('regression: before the contract loads Builderforce shows no number', () => {
    live.contract = null;
    render(<ComparePricing competitor="lovable" />);
    const entry = screen.getByRole('rowheader', { name: 'Entry price' }).closest('tr') as HTMLElement;
    expect(entry.querySelectorAll('td')[0]).toHaveTextContent('—');
  });

  it('renders nothing for an arena or vendor without a researched price', () => {
    const none = render(<ComparePricing arena="delivery" />);
    expect(none.container).toBeEmptyDOMElement();
    const unknown = render(<ComparePricing competitor="not-a-vendor" />);
    expect(unknown.container).toBeEmptyDOMElement();
  });
});
