import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BriefIssueDto } from '@builderforce/ai-brief-contract';

const api = vi.hoisted(() => ({ getLatestBrief: vi.fn() }));
vi.mock('@/lib/aiBriefApi', () => api);
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ isAuthenticated: false, authReady: true }) }));
vi.mock('@/lib/emailPreferencesApi', () => ({ emailPreferencesApi: { get: vi.fn(), update: vi.fn() } }));
const { reportBackgroundFailure } = vi.hoisted(() => ({ reportBackgroundFailure: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/lib/reportError', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/reportError')>()),
  reportBackgroundFailure,
}));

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

  // Changed deliberately: these two used to assert the card rendered NOTHING, which is why the
  // brief was unreachable from /blog before its first issue. They now assert the empty-state card.
  it('regression: renders the empty-state card with brief, library and email links when there is no issue', async () => {
    api.getLatestBrief.mockResolvedValue(null);
    render(<DailyBriefCard />);
    expect(await screen.findByText('aiBrief.card.emptyHeading')).toBeTruthy();
    expect(screen.getByText('aiBrief.card.openBrief').closest('a')?.getAttribute('href')).toBe('/blog/brief');
    expect(screen.getByText('aiBrief.card.browseLibrary').closest('a')?.getAttribute('href')).toBe('/blog/brief/library');
    expect(screen.getByText('aiBrief.email.guestPrompt')).toBeTruthy();
  });

  it('regression: renders the empty-state card, and does not throw, when the read fails', async () => {
    api.getLatestBrief.mockRejectedValue(new Error('network'));
    render(<DailyBriefCard />);
    await waitFor(() => expect(api.getLatestBrief).toHaveBeenCalled());
    expect(await screen.findByText('aiBrief.card.emptyHeading')).toBeTruthy();
    expect(reportBackgroundFailure).toHaveBeenCalled();
  });

  it('regression: shows a placeholder section (never nothing) while loading', () => {
    api.getLatestBrief.mockReturnValue(new Promise(() => {}));
    const { container } = render(<DailyBriefCard />);
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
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
