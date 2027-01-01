// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BoardOnScreenProvider } from '@/lib/canvas/BoardOnScreenContext';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useSelectionInReach } from './useSelectionInReach';

/* regression: Delete is heard on the window, so it removed a selection nobody could see. */
const wrap = document.createElement('div');
wrap.innerHTML = '<div data-at="canvas"></div><aside><button data-at="panel"></button></aside>';
const outside = document.createElement('button');
document.body.append(wrap, outside);

function reach(surface: string, { world = false, onScreen = true, scene = false, away = [] as string[], target = document.body as Element } = {}) {
  const wrapper = ({ children }: { children: ReactNode }) => <BoardOnScreenProvider onScreen={onScreen}><CanvasTestValues
    board={{ flowWrapRef: { current: wrap }, worldCameraRef: { current: world ? {} : null } } as never}
    boardState={{ surface } as never}
    runtime={{ framedBoardRef: { current: { nodes: away.map((id) => ({ id, hidden: true })) } } } as never}
  >{children}</CanvasTestValues></BoardOnScreenProvider>;
  const { result } = renderHook(() => useSelectionInReach(() => ['a', 'b'], scene), { wrapper });
  return result.current({ target } as unknown as KeyboardEvent);
}
const at = (name: string) => wrap.querySelector(`[data-at="${name}"]`)!;

describe('a key acts only on a selection that is on show', () => {
  it('regression: does nothing where the objects are not shown', () => {
    expect(reach('chat')).toBeNull();
    expect(reach('room')).toBeNull();
    expect(reach('graph', { onScreen: false })).toBeNull();
  });
  it('regression: does nothing for a key pressed in a panel or outside the canvas', () => {
    expect(reach('graph', { target: at('panel') })).toBeNull();
    expect(reach('graph', { target: outside })).toBeNull();
  });
  it('regression: leaves out what is hidden', () => {
    expect(reach('graph', { away: ['b'] })).toEqual(['a']);
  });
  it('acts on the board, on the World\'s ground and in the 3D space', () => {
    expect(reach('graph', { target: at('canvas') })).toEqual(['a', 'b']);
    expect(reach('room', { world: true })).toEqual(['a', 'b']);
    expect(reach('room', { scene: true })).toEqual(['a', 'b']);
  });
});
