import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

import { CANVAS_SURFACE_STORAGE_KEY } from '@/lib/canvasSurfaces';
import { writeSectionTourHistory } from '@/lib/onboarding/browserSectionTourHistory';
import { CREATION_CANVAS_TOUR } from './canvasSeed';
import { CreationCanvas } from './CreationCanvas';
import { openWorldPlace } from './testing/worldPlaces';

/** The first-visit tour offer is dismissed (as `CreationCanvas.test.tsx` does), so a case measures the landing, not the offer. */
function dismissTour() {
  writeSectionTourHistory(CREATION_CANVAS_TOUR.sectionId, 'guest', { ...CREATION_CANVAS_TOUR, visits: 1, outcome: 'dismissed' });
}

/**
 * THE CANVAS IS THE WORLD. A fresh or reloaded canvas lands on the World (its room reading) with NO object panel open; an
 * object's panel opens only when the person clicks that object (or a command / deep link names it). The board's objects stand on
 * the World's own ground: there is no flat board to open.
 */
describe('where a canvas lands', () => {
  beforeEach(() => { window.localStorage.clear(); });

  const surface = () => document.querySelector('[data-view]')?.getAttribute('data-view');

  async function expectWorldWithNoPanel() {
    expect(await screen.findByTestId('agent-world-surface')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-world-object')).not.toBeInTheDocument();
    expect(surface()).toBe('room');
  }

  it('regression: a fresh canvas lands on the World with no object panel open', async () => {
    dismissTour();
    render(<CreationCanvas sessionId="landing-fresh-test" persistence="local" />);
    await expectWorldWithNoPanel();
  });

  it.each(['graph', 'ideas'])('regression: a reload never reopens a panel, even one an older build remembered (%s)', async (remembered) => {
    dismissTour();
    window.localStorage.setItem(CANVAS_SURFACE_STORAGE_KEY, remembered);
    render(<CreationCanvas sessionId={`landing-reload-${remembered}-test`} persistence="local" />);
    await expectWorldWithNoPanel();
  });

  it('regression: opening a place opens its panel over the same World', async () => {
    dismissTour();
    render(<CreationCanvas sessionId="landing-open-place-test" persistence="local" />);
    await expectWorldWithNoPanel();
    const world = screen.getByTestId('agent-world-surface');
    // No Places list: a place is reached through the world (in jsdom, which draws no 3D, its header search).
    await openWorldPlace('Ideas');
    expect(await screen.findByTestId('agent-world-object')).toBeInTheDocument();
    expect(screen.getByTestId('agent-world-surface')).toBe(world);
  });

  it('regression: the first-visit tour steps out of an open panel to the ground for its palette step', async () => {
    render(<CreationCanvas initialSurface="ideas" sessionId="landing-tour-test" persistence="local" />);
    expect(await screen.findByTestId('agent-world-object')).toBeInTheDocument();
    // One tour at a time: the walk round the demo board's objects is offered first.
    fireEvent.click(within(await screen.findByRole('region', { name: 'What you were given' })).getByRole('button', { name: 'Not now' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start tour' }));
    const tour = await screen.findByRole('region', { name: 'Guided tour' });
    fireEvent.click(within(tour).getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(surface()).toBe('room'));
    expect(screen.queryByTestId('agent-world-object')).not.toBeInTheDocument();
    // What the step points at is on show, with the picker it opens.
    expect(screen.getByTestId('world-object-bar')).toHaveAttribute('data-tour', 'creation-object-palette');
    expect(screen.getByTestId('canvas-object-picker')).toBeInTheDocument();
  });
});
