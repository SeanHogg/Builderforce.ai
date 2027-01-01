import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

import { canvasPlacementFlags } from '@/domains/canvas/domain/canvasObject';
import { createLocalCreationSession, readLocalCreationSession, writeLocalCreationSession } from '@/lib/pendingWork';
import { CreationCanvas } from './CreationCanvas';
import { CanvasSelectionToolbar } from './stage/CanvasSelectionToolbar';
import { CanvasTestValues } from './testing/CanvasTestValues';
import { addWorldObject, findWorldPlaces, openWorldPlace } from './testing/worldPlaces';

/**
 * "Users don't know how to delete components on the canvas."
 *
 * Removing an object was reachable ONLY by selecting it and pressing Delete. Every other
 * thing a card can do is a visible control in its header row; the one that takes it away
 * was a keyboard shortcut nothing on the board mentioned. These assert that it is now
 * drawn, that it works, and that it honours the placement lock — which is the invariant
 * the trash could most easily have broken.
 */

const TITLE = 'Code workspace';

/** The open card's trash. */
async function trashOfOpenCard() {
  const nodeId = (await screen.findByTestId('canvas-node-code')).getAttribute('data-node-id')!;
  return screen.getByTestId(`canvas-node-delete-${nodeId}`);
}

describe('deleting an object from its card', () => {
  it('draws a trash on the card and takes the object off the board', async () => {
    render(<CreationCanvas sessionId="node-delete-test" persistence="local" />);
    await addWorldObject('code');
    await openWorldPlace(TITLE);

    const trash = await trashOfOpenCard();
    expect(trash).toHaveAttribute('aria-label', 'Remove Code workspace from the session');
    expect(trash).not.toBeDisabled();

    fireEvent.click(trash);
    await waitFor(() => expect(screen.queryByTestId('canvas-node-code')).toBeNull());
    // Gone from the World too, not only its panel closed.
    expect(await findWorldPlaces(TITLE)).toHaveLength(0);
  });

  /** Present and explained, not absent: "you cannot do this yet" and "this object is not
   *  deletable" are different statements, and only one of them is true. */
  it('disables the trash on a locked object and refuses the delete', async () => {
    // Stored locked: the Lock of a single object is on the World's own 3D bar, which jsdom does not draw (`useWorldEditing` tests it).
    const sessionId = createLocalCreationSession('A board with a locked object');
    const stored = (await readLocalCreationSession(sessionId))!;
    await writeLocalCreationSession(sessionId, {
      ...stored,
      nodes: [...stored.nodes, { id: 'locked', type: 'creation', position: { x: 600, y: 120 }, ...canvasPlacementFlags(true), data: { kind: 'code', title: TITLE, placementLocked: true } }],
    });
    render(<CreationCanvas sessionId={sessionId} persistence="local" />);
    await waitFor(async () => expect(await findWorldPlaces(TITLE)).toHaveLength(1));
    await openWorldPlace(TITLE);

    const trash = await trashOfOpenCard();
    expect(trash).toBeDisabled();
    expect(trash).toHaveAttribute('aria-label', 'Code workspace is locked in place — unlock it to remove it');

    fireEvent.click(trash);
    expect(screen.getByTestId('canvas-node-code')).toBeInTheDocument();
  });

  /** A selection of twelve objects has no single card to press a trash on; one object alone has its own bar beside it. */
  it('offers Delete in the toolbar of a selection of several', () => {
    const deleteSelection = vi.fn();
    const toolbar = (selected: string[], phone: { openCardId?: string; dockPanel?: string } | null = null) => <CanvasTestValues
      boardState={{ surface: 'room', surfaceOrigin: null, presentMode: false, phoneViewport: phone !== null } as never}
      sessionState={{ dockPanel: null, openCardId: null, ...phone } as never}
      host={{}}
      runtime={{ effectiveSelectedIds: selected } as never}
      actions={{ editing: { deleteSelection } as never }}
    ><CanvasSelectionToolbar /></CanvasTestValues>;
    const { rerender } = render(toolbar(['a', 'b']));
    fireEvent.click(screen.getByTestId('canvas-selection-delete'));
    expect(deleteSelection).toHaveBeenCalledTimes(1);

    rerender(toolbar(['a']));
    expect(screen.queryByTestId('canvas-selection-delete')).toBeNull();

    // regression: on a phone an open card or dock covers the ground, and the toolbar steps aside as the World's bar does.
    rerender(toolbar(['a', 'b'], {}));
    expect(screen.getByTestId('canvas-selection-delete')).toBeInTheDocument();
    for (const open of [{ openCardId: 'a' }, { dockPanel: 'outline' }]) {
      rerender(toolbar(['a', 'b'], open));
      expect(screen.queryByTestId('canvas-selection-delete')).toBeNull();
    }
  });
});

/**
 * The lock's two halves. Every writer of the lock used to spell `draggable: !locked` by
 * hand and leave `deletable` alone, so a locked object could not be nudged a pixel and
 * could still be erased outright with the Delete key.
 */
describe('canvasPlacementFlags', () => {
  it('locks movement and removal together', () => {
    expect(canvasPlacementFlags(true)).toEqual({ draggable: false, deletable: false });
    expect(canvasPlacementFlags(false)).toEqual({ draggable: true, deletable: true });
  });
});
