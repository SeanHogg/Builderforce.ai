// @vitest-environment jsdom
/**
 * The Room designer's picked-piece keys go through the ONE designer key rule (`designKeyAction` in @builderforce/stage3d),
 * the same one the Agent World's Design mode uses: R turns right, Shift+R left, Delete removes.
 */
import { act, fireEvent, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  ROOM_ROTATE_STEP, addRoomFurniture, defaultCanvasRoomDesign, removeRoomFurniture, turnRoomFurniture,
} from '@builderforce/creation-canvas-contract';
import { useFurnitureDesigner } from './useFurnitureDesigner';

vi.mock('@builderforce/stage3d', async () => {
  // The room's ONE drag preview is plain React: the real hook, without loading the renderer entry.
  const { useRoomDragPreview } = await import('../../../../../packages/stage3d/src/room/useRoomDragPreview');
  return { useRoomDragPreview };
});

const { design, furniture: desk } = addRoomFurniture(defaultCanvasRoomDesign(), { kind: 'desk' });

function pickDesk() {
  const commit = vi.fn();
  const view = renderHook(() => useFurnitureDesigner(design, commit, true));
  act(() => view.result.current.select(desk.id));
  return commit;
}

describe('the Room designer keys', () => {
  it('regression: R turns the picked piece right and Shift+R left, through the shared designer key rule', () => {
    const commit = pickDesk();
    fireEvent.keyDown(window, { key: 'r', code: 'KeyR' });
    expect(commit).toHaveBeenLastCalledWith(turnRoomFurniture(design, desk.id, ROOM_ROTATE_STEP));
    fireEvent.keyDown(window, { key: 'R', code: 'KeyR', shiftKey: true });
    expect(commit).toHaveBeenLastCalledWith(turnRoomFurniture(design, desk.id, -ROOM_ROTATE_STEP));
  });

  it('regression: the physical R key still turns on a layout where it types another letter', () => {
    const commit = pickDesk();
    fireEvent.keyDown(window, { key: 'к', code: 'KeyR' });
    expect(commit).toHaveBeenLastCalledWith(turnRoomFurniture(design, desk.id, ROOM_ROTATE_STEP));
  });

  it('regression: Delete removes the picked piece; another key does nothing', () => {
    const commit = pickDesk();
    fireEvent.keyDown(window, { key: 'x', code: 'KeyX' });
    expect(commit).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Delete', code: 'Delete' });
    expect(commit).toHaveBeenLastCalledWith(removeRoomFurniture(design, desk.id));
  });
});
