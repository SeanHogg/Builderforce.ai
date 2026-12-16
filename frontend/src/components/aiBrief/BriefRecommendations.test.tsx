import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BriefItemDto, BriefRecommendationDto } from '@builderforce/ai-brief-contract';

// The date formatter is next-intl's; a deterministic stand-in keeps the asserted prompt exact.
vi.mock('./useBriefDate', () => ({ useBriefDate: () => (date: string) => `formatted ${date}` }));

import { BriefRecommendations } from './BriefRecommendations';

const item = (id: string): BriefItemDto => ({
  id,
  url: `https://${id}.example`,
  title: `Item ${id}`,
  summary: `Summary ${id}`,
  whyItMatters: `Why ${id}`,
}) as BriefItemDto;

const recommendations: BriefRecommendationDto[] = [
  { rank: 2, title: 'Second', rationale: 'Rationale two', itemIds: ['b'] },
  { rank: 1, title: 'First', rationale: 'Rationale one', itemIds: ['a', 'missing'] },
];
const items = [item('a'), item('b')];

describe('BriefRecommendations', () => {
  const writeText = vi.fn<(text: string) => Promise<void>>();
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');

  beforeEach(() => {
    writeText.mockReset();
    writeText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
  });

  afterEach(() => {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('renders the Copy button beside the heading', () => {
    render(<BriefRecommendations recommendations={recommendations} items={items} date="2026-12-04" />);
    const button = screen.getByRole('button', { name: 'aiBrief.recommendations.copyAria' });
    expect(button.textContent).toContain('common.copy');
    expect(screen.getByText('aiBrief.recommendations.heading')).toBeTruthy();
  });

  it('copies the recommendations as a prompt for improving BuilderForce', async () => {
    render(<BriefRecommendations recommendations={recommendations} items={items} date="2026-12-04" />);
    fireEvent.click(screen.getByRole('button', { name: 'aiBrief.recommendations.copyAria' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenCalledWith([
      'aiBrief.recommendations.promptIntro formatted 2026-12-04',
      '',
      '## aiBrief.recommendations.rank 1 First',
      'Rationale one',
      '',
      'aiBrief.recommendations.basedOn',
      '- Item a (https://a.example)',
      '  Summary a',
      '  aiBrief.recommendations.promptWhyItMatters Why a',
      '',
      '## aiBrief.recommendations.rank 2 Second',
      'Rationale two',
      '',
      'aiBrief.recommendations.basedOn',
      '- Item b (https://b.example)',
      '  Summary b',
      '  aiBrief.recommendations.promptWhyItMatters Why b',
    ].join('\n'));
  });

  it('links only the cited items that are in the issue', () => {
    render(<BriefRecommendations recommendations={recommendations} items={items} date="2026-12-04" />);
    expect(screen.getByText('Item a').closest('a')).toBeTruthy();
    expect(screen.getByText('Item b').closest('a')).toBeTruthy();
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('regression: renders nothing when there are no recommendations', () => {
    const { container } = render(<BriefRecommendations recommendations={[]} items={items} date="2026-12-04" />);
    expect(container.innerHTML).toBe('');
  });
});
