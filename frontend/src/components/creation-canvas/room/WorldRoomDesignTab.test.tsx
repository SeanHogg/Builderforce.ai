import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { defaultCanvasRoomDesign, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import type { RoomDesignState } from './useRoomDesign';

/**
 * P6.1 (agent-world.md §5.1): the World's Room design tab is the designer rail ONLY. The World draws the room, so the
 * tab must not bring a second 3D scene, and an edit in the rail must reach the ONE writer (`room.change`) with the whole
 * design — the same path the `.room.json` upload and the World's furniture moves take.
 */

const session = vi.hoisted(() => ({ canEdit: true }));
const publish = vi.hoisted(() => ({ openPublishPanel: vi.fn() }));

vi.mock('@/lib/useTheme', () => ({ useTheme: () => ({ theme: 'dark' }) }));
vi.mock('@builderforce/stage3d/palette', () => ({ useRoomPalette: () => ({}) }));
// Only the drag preview is needed from the stage package; its main entry (the WebGL stage) must not load here.
vi.mock('@builderforce/stage3d', async () => ({
  useRoomDragPreview: (await import('../../../../../packages/stage3d/src/room/useRoomDragPreview')).useRoomDragPreview,
}));
vi.mock('../chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => ({ canEdit: session.canEdit }) }));
vi.mock('../canvasActionsContext', () => ({ useCanvasActionGroup: () => publish }));
vi.mock('./RoomDesignerRail', () => ({
  RoomDesignerRail: ({ designer, onPublishRoom }: { designer: { add: (kind: 'sofa') => void }; onPublishRoom?: unknown }) => (
    <div data-testid="room-designer" data-publish={onPublishRoom ? 'yes' : 'no'}>
      <button type="button" onClick={() => designer.add('sofa')}>add</button>
    </div>
  ),
}));

const { WorldRoomDesignTab } = await import('./WorldRoomDesignTab');
const { RoomDesignProvider } = await import('./useRoomDesign');

function roomState(editable: boolean, change = vi.fn<(next: CanvasRoomDesign) => void>()): RoomDesignState {
  return { design: defaultCanvasRoomDesign(), rooms: [], active: null, editable, change, applyPreset: vi.fn(), choose: vi.fn() };
}

function renderTab(room: RoomDesignState) {
  return render(<RoomDesignProvider value={room}><WorldRoomDesignTab /></RoomDesignProvider>);
}

describe('WorldRoomDesignTab', () => {
  it('renders the rail and no second 3D scene', () => {
    const { container } = renderTab(roomState(true));
    expect(screen.getByTestId('room-designer')).toBeTruthy();
    expect(container.querySelector('canvas')).toBeNull();
  });

  it('commits a rail edit through the shared room writer with the full design', () => {
    const change = vi.fn<(next: CanvasRoomDesign) => void>();
    const room = roomState(true, change);
    renderTab(room);
    fireEvent.click(screen.getByRole('button', { name: 'add' }));
    expect(change).toHaveBeenCalledTimes(1);
    const next = change.mock.calls[0]![0];
    expect(next.floor).toEqual(room.design.floor);
    expect(next.furniture).toHaveLength(room.design.furniture.length + 1);
  });

  it('offers Publish only to a viewer who may edit the board', () => {
    session.canEdit = false;
    renderTab(roomState(true));
    expect(screen.getByTestId('room-designer').getAttribute('data-publish')).toBe('no');
    session.canEdit = true;
  });

  it('shows nothing to a read-only viewer', () => {
    const { container } = renderTab(roomState(false));
    expect(container.innerHTML).toBe('');
  });
});
