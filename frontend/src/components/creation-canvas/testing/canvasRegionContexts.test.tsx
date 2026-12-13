// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

import { CanvasHostProvider, useCanvasHost } from '../canvasHostContext';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasChatPlacement } from '../canvasChatContext';
import { useExitToBoard } from '../regions/useExitToBoard';
import { canvasLensDefinition, canvasLensExit } from '@/lib/canvasLens';
import { CanvasTestValues } from './CanvasTestValues';

describe('the region-level contexts', () => {
  it('regression: the host provider carries the page\'s entry and the controls it draws, and nothing is read without it', () => {
    expect(() => renderHook(() => useCanvasHost())).toThrow(/CanvasHostProvider/);
    const onExit = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <CanvasHostProvider hostSurfaces={undefined} initialSurface="chat" initialFocusId="n1" initialPrompt="hello" stageActive={false} onExitToLibrary={onExit} workspaceSwitcher={null}>{children}</CanvasHostProvider>
    );
    const { result } = renderHook(() => useCanvasHost(), { wrapper });
    expect(result.current).toMatchObject({ initialSurface: 'chat', initialFocusId: 'n1', initialPrompt: 'hello', stageActive: false, onExitToLibrary: onExit });
  });

  it('regression: the runtime, the actions and the chat are read from their providers — never from props — and fail loudly outside them', () => {
    expect(() => renderHook(() => useCanvasSync())).toThrow(/CanvasRuntimeProvider/);
    expect(() => renderHook(() => useCanvasActionGroup('editing'))).toThrow(/CanvasActionsProvider/);
    expect(() => renderHook(() => useCanvasChatPlacement())).toThrow(/CanvasChatProvider/);
    const { result } = renderHook(() => ({ actions: { editing: useCanvasActionGroup('editing') }, chat: useCanvasChatPlacement(), runtime: useCanvasSync() }), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <CanvasTestValues runtime={{ cardsEditable: true }} actions={{ editing: { undo: vi.fn() } as never }} chat={{ promptInBrainPanel: false }}>{children}</CanvasTestValues>
      ),
    });
    expect(result.current.runtime.cardsEditable).toBe(true);
    expect(result.current.actions.editing.undo).toBeTypeOf('function');
    expect(result.current.chat.promptInBrainPanel).toBe(false);
  });

  it('regression: leaving a surface goes to the lens\'s exit target — the same answer the router and the object panel use', () => {
    const setSurface = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues boardState={{ surface: 'chat', setSurface } as never}>{children}</CanvasTestValues>;
    const { result } = renderHook(() => useExitToBoard(), { wrapper });
    result.current();
    const target = canvasLensExit(canvasLensDefinition('canvas'), 'chat');
    if (target) expect(setSurface).toHaveBeenCalledWith(target);
    else expect(setSurface).not.toHaveBeenCalled();
  });
});
