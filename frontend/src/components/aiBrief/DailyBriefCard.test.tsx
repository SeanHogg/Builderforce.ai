import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BriefIssueDto } from '@builderforce/ai-brief-contract';

const api = vi.hoisted(() => ({ getLatestBrief: vi.fn() }));
vi.mock('@/lib/aiBriefApi', () => api);

import { DailyBriefCard } from './DailyBriefCard';

const issue = (overrides: Partial<BriefIssueDto> = {}): BriefIssueDto => ({
  date: '2026-12-04',
  headline: 'Local models close the gap',
  summary: 'Three releases changed the picture.',
  publishedAt: '2026-12-04T09:00:00Z',
  recommendations: [],
  items: [
    { id: 'a', category: 'local-inference' },
    { id: 'b', category: 'agentic-ai' },
    { id: 'c', category: 'local-inference' },
  ] as BriefIssueDto['items'],
  ...overrides,
});

describe('DailyBriefCard', () => {
  beforeEach(() => { api.getLatestBrief.mockReset(); });

  it('renders nothing when there is no issue', async () => {
    api.getLatestBrief.mockResolvedValue(null);
    const { container } = render(<DailyBriefCard />);
    await waitFor(() => expect(api.getLatestBrief).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });

  it('renders nothing, and does not throw, when the read fails', async () => {
    api.getLatestBrief.mockRejectedValue(new Error('network'));
    const { container } = render(<DailyBriefCard />);
    await waitFor(() => expect(api.getLatestBrief).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });

  it('renders the headline, summary and links, with each category once', async () => {
    api.getLatestBrief.mockResolvedValue(issue());
    render(<DailyBriefCard />);
    expect(await screen.findByText('Local models close the gap')).toBeTruthy();
    expect(screen.getByText('Three releases changed the picture.')).toBeTruthy();
    expect(screen.getAllByText('aiBrief.category.local-inference')).toHaveLength(1);
    expect(screen.getByText('aiBrief.card.readToday').closest('a')?.getAttribute('href')).toBe('/blog/brief');
    expect(screen.getByText('aiBrief.card.browseLibrary').closest('a')?.getAttribute('href')).toBe('/blog/brief/library');
  });
});
