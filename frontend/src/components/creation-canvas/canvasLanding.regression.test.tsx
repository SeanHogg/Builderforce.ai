import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { CANVAS_SURFACE_STORAGE_KEY } from '@/lib/canvasSurfaces';
import { writeSectionTourHistory } from '@/lib/onboarding/browserSectionTourHistory';
import { CREATION_CANVAS_TOUR } from './canvasSeed';
import { CreationCanvas } from './CreationCanvas';

/** The first-visit tour offer is dismissed (as `CreationCanvas.test.tsx` does), so a case measures the landing, not the offer. */
function dismissTour() {
  writeSectionTourHistory(CREATION_CANVAS_TOUR.sectionId, 'guest', { ...CREATION_CANVAS_TOUR, visits: 1, outcome: 'dismissed' });
}

/**
 * THE CANVAS IS THE WORLD. A fresh or reloaded canvas lands on the World (its room reading) with NO object panel open; an
 * object's panel — the Board's included — opens only when the person clicks that object (or a command / deep link names it).
 * The default surface used to be the Board, and the Board now reads in the World as its object panel, so every canvas opened
 * with the Board's panel already open over the World.
 */
describe('where a canvas lands', () => {
  beforeEach(() => { window.localStorage.clear(); });

  async function expectWorldWithNoPanel() {
    expect(await screen.findByTestId('agent-world-surface')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-world-object')).not.toBeInTheDocument();
    // The ONE board stays mounted for when it is opened, released to its own box (not laid over a panel).
    expect(screen.getAllByTestId('canvas-board-frame')).toHaveLength(1);
    expect(screen.getByTestId('canvas-board-frame')).not.toHaveAttribute('data-in-panel');
  }

  it('regression: a fresh canvas lands on the World with no object panel open', async () => {
    dismissTour();
    render(<CreationCanvas sessionId="landing-fresh-test" persistence="local" />);
    await expectWorldWithNoPanel();
  });

  it('regression: a reload never reopens the Board panel, even one an older build remembered', async () => {
    dismissTour();
    window.localStorage.setItem(CANVAS_SURFACE_STORAGE_KEY, 'graph');
    render(<CreationCanvas sessionId="landing-reload-test" persistence="local" />);
    await expectWorldWithNoPanel();
  });

  it('regression: clicking the Board opens its panel, the one board laid over it', async () => {
    dismissTour();
    render(<CreationCanvas sessionId="landing-open-board-test" persistence="local" />);
    await expectWorldWithNoPanel();
    // No Places list: the Board is reached through the world (in jsdom, which draws no 3D, its header search).
    const tools = screen.queryByTestId('agent-world-header-tools') ?? screen.getByTestId('agent-world-surface');
    fireEvent.click(within(tools).getByRole('button', { name: 'Search' }));
    fireEvent.change(within(tools).getByRole('searchbox'), { target: { value: 'Board' } });
    fireEvent.click(within(tools.querySelector<HTMLElement>('.aw-search-results')!).getAllByRole('button', { name: 'Board' }).at(-1)!);

    expect(await screen.findByTestId('agent-world-object')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('canvas-board-frame')).toHaveAttribute('data-in-panel', 'true'));
    expect(screen.getAllByTestId('canvas-board-frame')).toHaveLength(1);
    // The Board's own tools ride that panel's bar.
    expect(screen.getByTestId('agent-world-object-bar')).toContainElement(await screen.findByRole('button', { name: 'Add to the board' }));
  });

  it('regression: the first-visit tour opens the Board for its palette step (the canvas landed on the World)', async () => {
    render(<CreationCanvas sessionId="landing-tour-test" persistence="local" />);
    await expectWorldWithNoPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Start tour' }));
    const tour = await screen.findByRole('region', { name: 'Guided tour' });
    fireEvent.click(within(tour).getByRole('button', { name: 'Next' }));
    expect(await screen.findByTestId('agent-world-object')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('canvas-board-frame')).toHaveAttribute('data-in-panel', 'true'));
    expect(screen.getByTestId('canvas-object-picker')).toBeInTheDocument();
  });
});
