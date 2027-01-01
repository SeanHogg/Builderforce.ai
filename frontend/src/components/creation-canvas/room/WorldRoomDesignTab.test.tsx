import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { defaultCanvasRoomDesign, moveRoomFurniture, ROOM_LAYOUT_CUSTOM, type CanvasRoomDesign } from '@builderforce/creation-canvas-contract';
import { roomDesignObjectsOf } from '@/lib/canvas/roomDesigns';
import { downloadJson } from '@/lib/download';
import type { RoomDesignState } from './useRoomDesign';

/**
 * P6.1 (agent-world.md §5.1): the World's Room design tab is the designer rail ONLY. The World draws the room, so the
 * tab must not bring a second 3D scene, and an edit in the rail must reach the ONE writer (`room.change`) with the whole
 * design — the same path the `.room.json` upload and the World's furniture moves take.
 */

const session = vi.hoisted(() => ({ canEdit: true }));
const publish = vi.hoisted(() => ({ openPublishPanel: vi.fn() }));

vi.mock('@/lib/useTheme', () => ({ useTheme: () => ({ theme: 'dark' }) }));
vi.mock('@builderforce/stage3d/palette', () => ({ useRoomPalette: () => ({ floor: '#665544', wall: '#ffffff', table: '#998877' }) }));
// Only the drag preview is needed from the stage package; its main entry (the WebGL stage) must not load here.
vi.mock('@builderforce/stage3d', async () => ({
  useRoomDragPreview: (await import('../../../../../packages/stage3d/src/room/useRoomDragPreview')).useRoomDragPreview,
}));
vi.mock('../chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => ({ canEdit: session.canEdit }) }));
vi.mock('../canvasActionsContext', () => ({ useCanvasActionGroup: (group: string) => group === 'publishing' ? publish : undefined }));
vi.mock('@/lib/canvasMediaStore', () => ({ uploadCanvasFile: vi.fn(), readCanvasMediaBytes: vi.fn() }));
vi.mock('@/lib/download', () => ({ downloadJson: vi.fn() }));

const { WorldRoomDesignTab } = await import('./WorldRoomDesignTab');
const { RoomDesignProvider } = await import('./useRoomDesign');

function roomState(editable: boolean, change = vi.fn<(next: CanvasRoomDesign) => void>()): RoomDesignState {
  const design = defaultCanvasRoomDesign();
  const rooms = roomDesignObjectsOf([{ id: 'room-1', data: { kind: 'room', title: 'HQ', roomDesign: design } }]);
  return { design, rooms, active: rooms[0]!, editable, change, applyPreset: vi.fn(), choose: vi.fn() };
}

function tab(room: RoomDesignState) {
  return <RoomDesignProvider value={room}><WorldRoomDesignTab /></RoomDesignProvider>;
}

describe('WorldRoomDesignTab', () => {
  it('renders the rail and no second 3D scene', () => {
    const { container } = render(tab(roomState(true)));
    expect(Array.from(container.children)).toEqual([screen.getByTestId('room-designer')]);
    expect(screen.queryByTestId('canvas-room-surface')).toBeNull();
    expect(container.querySelector('canvas')).toBeNull();
  });

  it('round-trips a rail edit and a World move through the shared design and .room.json', async () => {
    const change = vi.fn<(next: CanvasRoomDesign) => void>();
    const room = roomState(true, change);
    const { rerender } = render(tab(room));
    fireEvent.click(screen.getByTestId('room-add-sofa'));
    expect(change).toHaveBeenCalledTimes(1);
    const next = change.mock.calls[0]![0];
    expect(next).toEqual({ ...room.design, layout: ROOM_LAYOUT_CUSTOM, furniture: [...room.design.furniture, expect.objectContaining({ kind: 'sofa' })] });
    const moved = moveRoomFurniture(next, next.furniture.at(-1)!.id, 1, 1);
    rerender(tab({ ...room, design: moved }));
    fireEvent.keyDown(window, { key: 'r', code: 'KeyR' });
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(change).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /\.download$/ }));
    expect(downloadJson).toHaveBeenCalledWith(moved, 'hq.room.json');
    const [saved] = vi.mocked(downloadJson).mock.calls[0]!;
    fireEvent.change(screen.getByLabelText(/\.uploadDesign$/), { target: { files: [{ text: async () => JSON.stringify(saved) }] } });
    await waitFor(() => expect(change).toHaveBeenLastCalledWith(moved));
    expect(change).toHaveBeenCalledTimes(2);
  });

  it('offers Publish only to a viewer who may edit the board', () => {
    const room = roomState(true);
    const { rerender } = render(tab(room));
    fireEvent.click(screen.getByRole('button', { name: /\.sell$/ }));
    expect(publish.openPublishPanel).toHaveBeenCalledWith(room.active!.id);
    session.canEdit = false;
    rerender(tab(room));
    expect(screen.queryByRole('button', { name: /\.sell$/ })).toBeNull();
    session.canEdit = true;
  });

  it('shows nothing to a read-only viewer', () => {
    const { container } = render(tab(roomState(false)));
    expect(container).toBeEmptyDOMElement();
  });
});
