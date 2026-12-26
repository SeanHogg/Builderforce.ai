// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { newNode } from '../canvasNodeHelpers';
import { useCanvasObjectPlacement } from './useCanvasObjectPlacement';
import { useCanvasFileIntake } from './useCanvasFileIntake';

/*
 * regression: with the board in the World's side panel, a card picked from the object list was placed at the middle of the window,
 * moved below the card already there, and landed under the panel's edge. The board draws only what is inside its pane, so the
 * notice said "Added …" over a board with nothing new on it.
 */

const fitView = vi.fn(async () => true);
const flowRef = { current: { fitView, getZoom: () => 1.6, screenToFlowPosition: () => ({ x: 220, y: 27 }) } };
const existing = newNode('note', { x: 120, y: 140 });
const setNodes = vi.fn();
const wrapper = ({ children }: { children: ReactNode }) => (
  <CanvasTestValues
    board={{ flowRef, nodes: [existing], setNodes } as never}
    boardState={{ connectionKind: 'reference', openNodeInspector: vi.fn(), setObjectPicker: vi.fn(), setPrompt: vi.fn(), t: (key: string) => key, tStep: (key: string) => key, importLabel: (key: string) => key } as never}
    sessionState={{ timeline: [] } as never}
    runtime={{ cardsEditable: true, localizedTourDefaults: () => ({}) } as never}
    host={{ stageActive: true }}
  >{children}</CanvasTestValues>
);
/** The ids of the cards the last `setNodes` updater appended. */
const appendedIds = () => (setNodes.mock.calls[0]![0] as (nodes: unknown[]) => Array<{ id: string }>)([]).map(({ id }) => id);

beforeEach(() => { vi.useFakeTimers(); fitView.mockClear(); setNodes.mockClear(); });
afterEach(() => { vi.useRealTimers(); });

describe('a card the person adds is brought into view', () => {
  it('regression: picked from the object list, at the zoom the board is read at', () => {
    const { result } = renderHook(useCanvasObjectPlacement, { wrapper });
    act(() => { result.current.pickObject('testPlan'); });
    expect(fitView).not.toHaveBeenCalled();
    act(() => { vi.runAllTimers(); });
    expect(fitView).toHaveBeenCalledWith(expect.objectContaining({ nodes: appendedIds().map((id) => ({ id })), maxZoom: 1.6 }));
  });

  it('regression: inserted after another card', () => {
    const { result } = renderHook(useCanvasObjectPlacement, { wrapper });
    act(() => { result.current.pickObject('testPlan', existing.id); vi.runAllTimers(); });
    expect(fitView).toHaveBeenCalledWith(expect.objectContaining({ nodes: appendedIds().map((id) => ({ id })) }));
  });

  it('regression: the cards of dropped files, together', () => {
    const { result } = renderHook(() => useCanvasFileIntake({ addAtCenter: vi.fn(), attachmentBytesStrategy: vi.fn() as never, mediaSink: vi.fn() as never, openBrainDock: vi.fn(), seatTeammate: vi.fn() }), { wrapper });
    act(() => { void result.current.addFilesToCanvas([new File(['a'], 'a.txt'), new File(['b'], 'b.txt')], { x: 0, y: 900 }); vi.advanceTimersByTime(0); });
    expect(appendedIds()).toHaveLength(2);
    expect(fitView).toHaveBeenCalledWith(expect.objectContaining({ nodes: appendedIds().map((id) => ({ id })) }));
  });

  it('a captured idea does not move the board: the person is still typing into the list', () => {
    const { result } = renderHook(useCanvasObjectPlacement, { wrapper });
    act(() => { result.current.appendAtCenter('idea'); vi.runAllTimers(); });
    expect(fitView).not.toHaveBeenCalled();
  });
});
