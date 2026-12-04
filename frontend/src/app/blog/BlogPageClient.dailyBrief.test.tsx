import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BriefIssueDto } from '@builderforce/ai-brief-contract';

vi.mock('next/navigation', () => ({
  usePathname: () => '/blog',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, replace: () => {} }),
}));

const api = vi.hoisted(() => ({ getLatestBrief: vi.fn() }));
vi.mock('@/lib/aiBriefApi', () => api);

import BlogPageClient from './BlogPageClient';

const briefLinks = new Set(['/blog/brief', '/blog/brief/library']);
const articleLinks = () =>
  screen.queryAllByRole('link').filter((a) => {
    const href = a.getAttribute('href') ?? '';
    return href.startsWith('/blog/') && !briefLinks.has(href);
  });

describe('BlogPageClient with the Daily AI Brief card mounted', () => {
  beforeEach(() => { api.getLatestBrief.mockReset(); });

  it('regression: the blog list still pages its articles when a brief exists', async () => {
    api.getLatestBrief.mockResolvedValue({
      date: '2026-12-04',
      headline: 'Headline of the day',
      summary: 'Summary',
      publishedAt: '2026-12-04T09:00:00Z',
      items: [],
      recommendations: [],
    } satisfies BriefIssueDto);
    render(<BlogPageClient />);
    expect(await screen.findByText('Headline of the day')).toBeTruthy();
    expect(articleLinks()).toHaveLength(9);
    expect(screen.getByLabelText('blog.paginationLabel')).toBeTruthy();
  });

  it('regression: the blog list is unchanged when there is no brief or the read fails', async () => {
    api.getLatestBrief.mockRejectedValue(new Error('offline'));
    render(<BlogPageClient />);
    expect(articleLinks()).toHaveLength(9);
    expect(screen.queryByText('aiBrief.card.readToday')).toBeNull();
  });
});
