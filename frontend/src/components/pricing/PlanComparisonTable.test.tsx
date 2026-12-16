import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FIXTURE_NUMBERS, pricingContractFixture } from '@/lib/pricingContract.fixture';

// Real English catalog copy: the labels and ICU formats are the thing under test.
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const { PlanComparisonTable, PlanLimitHighlights } = await import('./PlanComparisonTable');

const contract = pricingContractFixture();
const columns = contract.plans.map((plan) => ({
  tier: plan.tier,
  name: plan.tier.toUpperCase(),
  priceLabel: `price-${plan.tier}`,
  footer: <button type="button">cta-{plan.tier}</button>,
}));

const rowOf = (label: string) => screen.getByRole('rowheader', { name: label }).closest('tr') as HTMLElement;

describe('PlanComparisonTable', () => {
  it('renders one column per plan with the supplied header and footer', () => {
    render(<PlanComparisonTable plans={contract.plans} columns={columns} />);

    for (const plan of contract.plans) {
      expect(screen.getByRole('columnheader', { name: new RegExp(plan.tier.toUpperCase()) })).toBeInTheDocument();
      expect(screen.getByText(`price-${plan.tier}`)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: `cta-${plan.tier}` })).toBeInTheDocument();
    }
  });

  it('renders the AI credits, container minutes, storage and retention rows from the contract values', () => {
    render(<PlanComparisonTable plans={contract.plans} columns={columns} />);

    const credits = rowOf('AI credits');
    expect(credits).toHaveTextContent(String(FIXTURE_NUMBERS.pro.credits));
    expect(credits).toHaveTextContent(String(FIXTURE_NUMBERS.teams.credits));

    const minutes = rowOf('Container minutes');
    expect(minutes).toHaveTextContent(String(FIXTURE_NUMBERS.pro.containers));
    expect(minutes).toHaveTextContent(String(FIXTURE_NUMBERS.teams.containers));

    const retention = rowOf('History retention');
    expect(retention).toHaveTextContent(`${FIXTURE_NUMBERS.pro.retentionDays} days`);
    expect(retention).toHaveTextContent(`${FIXTURE_NUMBERS.free.retentionDays} days`);

    const storage = rowOf('Data storage');
    expect(storage).toHaveTextContent(/MB|megabyte/i);
    expect(storage).toHaveTextContent(/GB|gigabyte/i);
  });

  it('regression: one byte format everywhere (2026-12-16) — storage cells follow the shared byte rule', () => {
    render(<PlanComparisonTable plans={contract.plans} columns={columns} />);
    const storage = rowOf('Data storage');
    // The fixture stores 12 MiB and 3 GiB: clean plan figures, one decimal.
    expect(storage).toHaveTextContent(/12\.0\s?MB/);
    expect(storage).toHaveTextContent(/3\.0\s?GB/);
  });

  it('shows no number the contract did not supply: a different contract renders different numbers', () => {
    const changed = pricingContractFixture();
    const credits = changed.plans[1]!.limits.find((limit) => limit.key === 'aiCreditsMonthlyPerSeat')!;
    credits.value = 5151;
    render(<PlanComparisonTable plans={changed.plans} columns={columns} />);

    expect(rowOf('AI credits')).toHaveTextContent('5,151');
    expect(rowOf('AI credits')).not.toHaveTextContent(String(FIXTURE_NUMBERS.pro.credits));
  });

  it('words zero credits as Auto only and zero container minutes as not included', () => {
    render(<PlanComparisonTable plans={contract.plans} columns={columns} />);

    expect(within(rowOf('AI credits')).getByText('Auto only')).toBeInTheDocument();
    expect(within(rowOf('Container minutes')).getByText('Not included')).toBeInTheDocument();
  });

  it('restates images and video as example equivalents of the credits, from the contract cost', () => {
    render(<PlanComparisonTable plans={contract.plans} columns={columns} creditExamples={contract.creditExamples} />);

    const images = Math.floor(FIXTURE_NUMBERS.pro.credits / contract.creditExamples.imageCredits);
    expect(rowOf('Images')).toHaveTextContent(`≈ ${images} images`);
    const seconds = Math.floor(FIXTURE_NUMBERS.teams.credits / contract.creditExamples.videoSecondCredits);
    expect(rowOf('Video')).toHaveTextContent(`≈ ${seconds} seconds of video`);
    expect(within(rowOf('Video')).getByText('Needs a credit pack')).toBeInTheDocument();
  });

  it('falls back to "draws AI credits" when the contract gives no example cost', () => {
    render(<PlanComparisonTable plans={contract.plans} columns={columns} />);
    expect(within(rowOf('Images')).getAllByText('Draws AI credits').length).toBeGreaterThan(0);
  });

  it('labels unlimited and yes/no cells for assistive technology', () => {
    render(<PlanComparisonTable plans={contract.plans} columns={columns} />);

    expect(within(rowOf('Cloud agent runs')).getByText('Unlimited')).toBeInTheDocument();
    expect(within(rowOf('Approval workflows')).getAllByRole('img', { name: 'Yes' }).length).toBe(2);
  });

  it('pins the feature column as a row header so the label stays with its values when the table scrolls', () => {
    render(<PlanComparisonTable plans={contract.plans} columns={columns} />);

    expect(screen.getByRole('columnheader', { name: 'Feature' })).toHaveAttribute('scope', 'col');
    expect(screen.getByRole('rowheader', { name: 'Data storage' })).toHaveAttribute('scope', 'row');
  });

  it('renders the footnote when given one', () => {
    render(<PlanComparisonTable plans={contract.plans} columns={columns} footnote="footnote-text" />);
    expect(screen.getByText('footnote-text')).toBeInTheDocument();
  });
});

describe('PlanLimitHighlights', () => {
  it('lists only the call-out limits for one plan, from the contract', () => {
    const pro = contract.plans[1]!;
    const { container } = render(<PlanLimitHighlights plan={pro} />);

    expect(container).toHaveTextContent(String(FIXTURE_NUMBERS.pro.credits));
    expect(container).toHaveTextContent(`${FIXTURE_NUMBERS.pro.retentionDays} days`);
    expect(container).not.toHaveTextContent('Approval workflows');
  });
});
