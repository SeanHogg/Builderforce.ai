import 'fake-indexeddb/auto';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalCreationSession, readLocalCreationSession, writeLocalCreationSession } from '@/lib/pendingWork';
import { CreationCanvas } from './CreationCanvas';
import { AUTHORED_EVALUATION, answerCanvasTurns, chooseWhereModelsRun, holdCanvasTurns } from '@/test/canvasTurnRunnerMock';
import { addWorldObject, findWorldPlaces, openWorldPlace } from './testing/worldPlaces';

// The card is opened through the World's search, which is found by its real name.
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

// Only the model call is replaced — see `canvasTurnRunnerMock`. Every turn stays in flight
// unless a test answers it, so nothing leaves jsdom.
vi.mock('@/lib/creationCanvasAi', async (importOriginal) => (await import('@/test/canvasTurnRunnerMock')).canvasTurnRunnerModule(
  await importOriginal<typeof import('@/lib/creationCanvasAi')>(),
));

// No suite-level timeout override — see the note in `CreationCanvas.test.tsx`:
// the 15s cap was a mitigation for a render loop that no longer exists, and it
// now only cuts off heavy mounts when this file runs alongside the rest of
// `src/components` rather than on its own.
describe('CreationCanvas with the real board and World', () => {
  beforeEach(() => {
    holdCanvasTurns();
    chooseWhereModelsRun();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('hydrates an anonymous local Session without an update-depth loop', async () => {
    const errors: unknown[][] = [];
    vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { errors.push(args); });
    // The auto-submitted turn answers shortly after hydration and lands a real object on
    // the board through the tool path, so the store syncs again inside the window below.
    answerCanvasTurns('Added an evaluation of the board.', { object: AUTHORED_EVALUATION, delayMs: 300 });
    const sessionId = createLocalCreationSession('Build a new website');

    render(<CreationCanvas sessionId={sessionId} persistence="local" />);

    await waitFor(() => expect(screen.getAllByText('Build a new website').length).toBeGreaterThan(0));
    // The initial prompt auto-submits after hydration. Stay mounted through that
    // update as well; the production failure appeared after the first store sync.
    await new Promise((resolve) => window.setTimeout(resolve, 1_200));
    expect(errors.map((args) => args.join(' ')).join('\n')).not.toMatch(/maximum update depth|error #185/i);
  });

  /**
   * A CARD MUST SURVIVE A BOARD UPDATE.
   *
   * The card open in the World's panel is drawn by `renderThreeDCard`, from a `nodes`
   * that changes identity on every board event — a selection, a drag, each streamed
   * Brain token writing the transcript back onto the chat Object. A card remounted by
   * one of those loses whatever local state it was holding.
   *
   * Reported as "Edit dashboard does nothing": the remount lands between the mousedown
   * that SELECTS a card and the click on a control inside it, so the first press hit an
   * element that no longer existed, and any editor that did open closed again on the
   * next board event.
   *
   * The assertion is on the DOM node's IDENTITY rather than on the editor being visible,
   * because identity is the actual invariant — a remounted card can look identical and
   * still have thrown away every piece of state inside it.
   */
  it('keeps an open card mounted across a board update', async () => {
    const sessionId = createLocalCreationSession('A board with a dashboard on it');
    const stored = (await readLocalCreationSession(sessionId))!;
    await writeLocalCreationSession(sessionId, {
      ...stored,
      nodes: [
        ...stored.nodes,
        { id: 'dash', type: 'creation', position: { x: 600, y: 120 }, data: { kind: 'dashboard', title: 'Board update' } },
      ],
    });

    render(<CreationCanvas sessionId={sessionId} persistence="local" />);

    // The board is read from the device's store (asynchronous), so wait for THIS board's card — the
    // starter board that precedes it also has a dashboard.
    await waitFor(async () => expect(await findWorldPlaces('Board update')).toHaveLength(1));
    await openWorldPlace('Board update');
    await screen.findByTestId('canvas-node-density-dash');
    const dashboard = screen.getByTestId('canvas-node-dashboard');
    // The card is EDITABLE, which is the precondition for it holding the state a remount
    // destroys: this toggle and the dashboard's own "Edit dashboard" button render on the
    // same `onEditData` condition.
    expect(screen.getByTestId('canvas-node-density-dash')).toBeInTheDocument();

    // A board mutation on a DIFFERENT object: adding one rewrites `nodes` and moves the selection.
    await addWorldObject('code');
    expect(await findWorldPlaces('Code workspace')).toHaveLength(1);
    expect(screen.getByTestId('canvas-node-dashboard')).toBe(dashboard);

    // And one on the card itself: it is redrawn in place.
    fireEvent.click(screen.getByTestId('canvas-node-density-dash'));
    await waitFor(() => expect(dashboard).toHaveAttribute('data-density', 'preview'));
    expect(screen.getByTestId('canvas-node-dashboard')).toBe(dashboard);
  });
});
