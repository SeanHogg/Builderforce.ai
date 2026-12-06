import { render, screen } from '@testing-library/react';
import ReactMarkdown from 'react-markdown';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pricingContractFixture } from '@/lib/pricingContract.fixture';

// Real English catalog copy: the table's labels are part of what a reader sees.
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));

const pricing = vi.hoisted(() => ({ contract: null as unknown, card: null as unknown }));
vi.mock('@/lib/usePricingContract', () => ({ usePricingContract: () => ({ contract: pricing.contract, error: null }) }));
vi.mock('@/lib/useApiPriceCard', () => ({
  useApiPriceCard: (enabled = true) => ({ card: enabled ? pricing.card : null, error: null }),
}));

const { FENCED_BLOCK_COMPONENTS, renderFencedBlock } = await import('./fencedBlocks');

const post = (body: string) => render(<ReactMarkdown components={FENCED_BLOCK_COMPONENTS}>{body}</ReactMarkdown>);

beforeEach(() => {
  pricing.contract = pricingContractFixture();
  pricing.card = null;
});

describe('a bf-price-table block in a post', () => {
  it('regression: renders the live price table for an arena', () => {
    post('Intro\n\n```bf-price-table\n{"arena":"builders"}\n```\n\nOutro');
    const table = screen.getByTestId('compare-price-table');
    expect(table).toBeInTheDocument();
    // Builderforce's price is the contract's, vendors' come from the bundled rows.
    expect(table).toHaveTextContent('17.17');
    expect(screen.getByRole('columnheader', { name: 'Lovable' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Base44' })).toBeInTheDocument();
    expect(screen.getByText('Intro')).toBeInTheDocument();
    expect(screen.getByText('Outro')).toBeInTheDocument();
  });

  it('renders one vendor against Builderforce when the post names a competitor by its slug', () => {
    post('```bf-price-table\n{"competitor":"claude-code"}\n```');
    expect(screen.getByRole('columnheader', { name: 'Claude Code' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Devin' })).not.toBeInTheDocument();
  });

  it('reads the gateway card for a gateway table', () => {
    pricing.card = { passThroughFeePct: 7.7, requestFeeCents: 3, volumeTiers: [], savingsSharePct: 33, minimumTopUpCents: 2500, byo: { freeRequestFeeCents: 4, paidRequestFeeCents: 0 } };
    post('```bf-price-table\n{"arena":"gateway","competitor":"requesty"}\n```');
    expect(screen.getByTestId('compare-price-table')).toHaveTextContent('7.7%');
  });

  it('regression: a malformed block stays visible as code instead of vanishing', () => {
    const { container } = post('```bf-price-table\n{"arena":"nope"}\n```');
    expect(screen.queryByTestId('compare-price-table')).not.toBeInTheDocument();
    expect(container.querySelector('pre')).toHaveTextContent('"arena":"nope"');
  });

  it('leaves an ordinary code block alone', () => {
    const { container } = post('```ts\nconst a = 1;\n```');
    expect(container.querySelector('pre code')).toHaveTextContent('const a = 1;');
  });
});

describe('renderFencedBlock', () => {
  it('knows both fence languages and nothing else', () => {
    expect(renderFencedBlock(['language-ts'], 'x')).toBeNull();
    expect(renderFencedBlock([], 'x')).toBeNull();
    expect(renderFencedBlock(['language-bf-price-table'], '{"arena":"builders"}')).not.toBeNull();
    expect(renderFencedBlock(['language-bf-price-table'], 'oops')).toBeNull();
    expect(renderFencedBlock(['language-bf-figure'], 'oops')).toBeNull();
  });
});
