// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { BoardOnScreenProvider } from '@/lib/canvas/BoardOnScreenContext';
import { CanvasPresentBar } from '../stage/CanvasPresentBar';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasPresentation } from './useCanvasPresentation';

/*
 * regression: presenting a board with no frames hid every bar and drew none of its own, and Escape asked for a step first, so there was
 * no way out. And an Escape that closed a menu also cleared the selection under it.
 */
const setPresentMode = vi.fn();
const setSelectedIds = vi.fn();
const movePresentation = vi.fn();
const noop = () => undefined;
const commands = { copyObjects: noop, deleteObjects: noop, duplicateObjects: noop, pasteSelection: noop, redo: noop, undo: noop, selectionIds: () => ['a'] } as unknown as Parameters<typeof useCanvasPresentation>[0];
afterEach(() => { cleanup(); vi.clearAllMocks(); });

const values = (presenting: boolean, children: ReactNode, steps: unknown[] = []) => <BoardOnScreenProvider onScreen><CanvasTestValues
  board={{ nodes: [], setSelectedIds, worldCameraRef: { current: {} } } as never}
  boardState={{ presentMode: presenting, presentModeRef: { current: presenting }, setPresentMode } as never}
  sessionState={{ presentStep: 0, setPresentStep: noop } as never}
  runtime={{ framedBoardRef: { current: { nodes: [] } } } as never}
  actions={{ editing: { presentationSteps: steps, movePresentation } } as never}
>{children}</CanvasTestValues></BoardOnScreenProvider>;
const keys = (presenting: boolean) => renderHook(() => useCanvasPresentation(commands), { wrapper: ({ children }: { children: ReactNode }) => values(presenting, children) });

describe('the way out of a presentation', () => {
  it('regression: a board with no frames still has Exit, and nothing to walk', () => {
    render(values(true, <CanvasPresentBar />));
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    expect(setPresentMode).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('with frames it walks them, with the same Exit', () => {
    render(values(true, <CanvasPresentBar />, [{ index: 0, nodeId: 'a', title: 'One' }, { index: 1, nodeId: 'b', title: 'Two' }]));
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(3);
    fireEvent.click(buttons[1]!);
    expect(movePresentation).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('is drawn only while presenting', () => {
    render(values(false, <CanvasPresentBar />));
    expect(screen.queryByTestId('canvas-present-bar')).toBeNull();
  });

  it('regression: Escape leaves it with no step to show, and keeps the selection', () => {
    keys(true);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(setPresentMode).toHaveBeenCalledExactlyOnceWith(false);
    expect(setSelectedIds).not.toHaveBeenCalled();
  });
});

describe('Escape on the board', () => {
  it('clears the selection', () => {
    keys(false);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(setSelectedIds).toHaveBeenCalledExactlyOnceWith([]);
  });

  it('regression: an Escape a menu already took leaves the selection as it was', () => {
    keys(false);
    const menu = (event: KeyboardEvent) => event.preventDefault();
    document.addEventListener('keydown', menu);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    document.removeEventListener('keydown', menu);
    expect(setSelectedIds).not.toHaveBeenCalled();
  });
});
