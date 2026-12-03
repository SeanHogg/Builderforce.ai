import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { StudioCard } from './StudioCardList';

const CARDS: StudioCard[] = [
  { key: 'a', href: '/studio/a', title: 'Alpha idea', updatedAt: '2026-11-01T10:00:00Z', stage: 'idea' },
  { key: 'b', href: '/studio/b', title: 'Bravo build', updatedAt: '2026-11-02T10:00:00Z', stage: 'make' },
  { key: 'c', href: '/studio/c', title: 'Charlie running', updatedAt: '2026-11-03T10:00:00Z', stage: 'run' },
  { key: 'd', href: '/studio/d', title: 'Delta reaching', updatedAt: '2026-11-04T10:00:00Z', stage: 'reach' },
];

vi.mock('./useStudioApps', () => ({ useStudioApps: () => CARDS }));
vi.mock('@/hooks/useBrowserOnline', () => ({ useBrowserOnline: () => true }));

import { StudioApps } from './StudioApps';

describe('StudioApps — the Your apps grid and its stage filter', () => {
  it('regression: Making narrows the grid to idea | make, Live to run | measure | reach, All restores it', () => {
    render(<StudioApps />);
    const titles = () => screen.getAllByRole('listitem').map((item) => item.textContent ?? '');
    expect(titles()).toHaveLength(4);

    const group = screen.getByRole('group', { name: 'studio.home.filterLabel' });
    const making = within(group).getByRole('button', { name: 'studio.home.filterMaking' });
    const live = within(group).getByRole('button', { name: 'studio.home.filterLive' });
    const all = within(group).getByRole('button', { name: 'studio.home.filterAll' });
    expect(all).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(making);
    expect(making).toHaveAttribute('aria-pressed', 'true');
    expect(titles().join('|')).toMatch(/Alpha idea/);
    expect(titles().join('|')).toMatch(/Bravo build/);
    expect(titles().join('|')).not.toMatch(/Charlie running|Delta reaching/);

    fireEvent.click(live);
    expect(titles().join('|')).toMatch(/Charlie running/);
    expect(titles().join('|')).toMatch(/Delta reaching/);
    expect(titles().join('|')).not.toMatch(/Alpha idea|Bravo build/);

    fireEvent.click(all);
    expect(titles()).toHaveLength(4);
  });

  it('shows the count and a stage chip on each card', () => {
    render(<StudioApps />);
    expect(screen.getByRole('heading', { name: 'studio.home.yourApps' }).parentElement).toHaveTextContent('4');
    expect(screen.getByText('nav.stage.run')).toBeInTheDocument();
  });
});
