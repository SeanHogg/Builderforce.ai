import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CanvasCard } from './CanvasCardList';

const CARDS: CanvasCard[] = [
  { key: 'a', href: '/create/a', title: 'Alpha idea', updatedAt: '2026-11-01T10:00:00Z', stage: 'idea' },
  { key: 'b', href: '/create/b', title: 'Bravo build', updatedAt: '2026-11-02T10:00:00Z', stage: 'make' },
  { key: 'c', href: '/create/c', title: 'Charlie running', updatedAt: '2026-11-03T10:00:00Z', stage: 'run' },
  { key: 'd', href: '/create/d', title: 'Delta reaching', updatedAt: '2026-11-04T10:00:00Z', stage: 'reach' },
];

vi.mock('./useDeviceBoardCards', () => ({ useDeviceBoards: () => ({ cards: CARDS, pending: [], refresh: () => undefined }) }));
vi.mock('@/hooks/useBrowserOnline', () => ({ useBrowserOnline: () => true }));
vi.mock('@/lib/pendingWork', () => ({}));
vi.mock('@/lib/canvasPhaseReadiness', () => ({ boardFrontier: vi.fn() }));

import { CanvasDeviceBoards } from './CanvasDeviceBoards';

describe('CanvasDeviceBoards — the device board grid and its stage filter', () => {
  it('regression: Making narrows the grid to idea | make, Live to run | measure | reach, All restores it', () => {
    render(<CanvasDeviceBoards />);
    const titles = () => screen.getAllByRole('listitem').map((item) => item.textContent ?? '');
    expect(titles()).toHaveLength(4);

    const group = screen.getByRole('group', { name: 'canvasLibrary.home.filterLabel' });
    const making = within(group).getByRole('button', { name: 'canvasLibrary.home.filterMaking' });
    const live = within(group).getByRole('button', { name: 'canvasLibrary.home.filterLive' });
    const all = within(group).getByRole('button', { name: 'canvasLibrary.home.filterAll' });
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
    render(<CanvasDeviceBoards />);
    expect(screen.getByRole('heading', { name: 'canvasLibrary.home.deviceBoards' }).parentElement).toHaveTextContent('4');
    expect(screen.getByText('nav.stage.run')).toBeInTheDocument();
  });
});
