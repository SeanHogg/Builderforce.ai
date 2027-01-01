// @vitest-environment jsdom
import { fireEvent, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardOnScreenProvider } from '@/lib/canvas/BoardOnScreenContext';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasPresentation } from './useCanvasPresentation';

/* regression: the Delete key on an object selected on the World's ground goes the way of the bar's Delete button: the one `deleteObjects`. */
const wrap = document.createElement('div');
wrap.innerHTML = '<div data-at="canvas" tabindex="0"></div><input data-at="field">';
document.body.append(wrap);
const commands = { copyObjects: vi.fn(), deleteObjects: vi.fn(), duplicateObjects: vi.fn(), pasteSelection: vi.fn(), redo: vi.fn(), undo: vi.fn() };
afterEach(() => vi.clearAllMocks());

function press(key: string, { ids = ['a'], canEdit = true, at = 'canvas' } = {}) {
  const wrapper = ({ children }: { children: ReactNode }) => <BoardOnScreenProvider onScreen><CanvasTestValues
    board={{ flowWrapRef: { current: wrap }, worldCameraRef: { current: {} } } as never}
    boardState={{ presentMode: false, presentModeRef: { current: false }, setPresentMode: vi.fn() } as never}
    sessionState={{ presentStep: 0, setPresentStep: vi.fn() } as never}
    session={{ canEdit }}
    runtime={{ framedBoardRef: { current: { nodes: [] } } } as never}
  >{children}</CanvasTestValues></BoardOnScreenProvider>;
  const { unmount } = renderHook(() => useCanvasPresentation({ ...commands, selectionIds: () => ids }), { wrapper });
  fireEvent.keyDown(wrap.querySelector(`[data-at="${at}"]`)!, { key });
  unmount();
}

describe('the Delete key on the World\'s ground', () => {
  it.each(['Delete', 'Backspace'])('regression: %s deletes what is selected, once', (key) => {
    press(key, { ids: ['a', 'b'] });
    expect(commands.deleteObjects.mock.calls).toEqual([[['a', 'b']]]);
  });
  it('deletes nothing without a selection, without the right to edit, or while a field is typed in', () => {
    press('Delete', { ids: [] });
    press('Delete', { canEdit: false });
    press('Delete', { at: 'field' });
    expect(commands.deleteObjects).not.toHaveBeenCalled();
  });
});
