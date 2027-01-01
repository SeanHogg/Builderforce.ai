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
 * regression: an added card could land where nobody was looking, so the notice said "Added …" over a view with nothing new in it.
 */

const focusObjects = vi.fn();
const at = () => ({ x: 220, y: 27 });
const worldCameraRef = { current: { focusObjects, pointToBoard: at, centre: at } };
const existing = newNode('note', { x: 120, y: 140 });
const setNodes = vi.fn();
const wrapper = ({ children }: { children: ReactNode }) => (
  <CanvasTestValues
    board={{ worldCameraRef, nodes: [existing], setNodes } as never}
    boardState={{ connectionKind: 'reference', openNodeInspector: vi.fn(), setObjectPicker: vi.fn(), setPrompt: vi.fn(), t: (key: string) => key, tStep: (key: string) => key, importLabel: (key: string) => key } as never}
    sessionState={{ timeline: [] } as never}
    runtime={{ cardsEditable: true, localizedTourDefaults: () => ({}) } as never}
    host={{ stageActive: true }}
  >{children}</CanvasTestValues>
);
/** The ids of the cards the last `setNodes` updater appended. */
const appendedIds = () => (setNodes.mock.calls[0]![0] as (nodes: unknown[]) => Array<{ id: string }>)([]).map(({ id }) => id);

beforeEach(() => { vi.useFakeTimers(); focusObjects.mockClear(); setNodes.mockClear(); });
afterEach(() => { vi.useRealTimers(); });

describe('a card the person adds is brought into view', () => {
  it('regression: added at the middle of the view, once the World has received it', () => {
    const { result } = renderHook(useCanvasObjectPlacement, { wrapper });
    act(() => { result.current.addAtCenter('testPlan'); });
    expect(focusObjects).not.toHaveBeenCalled();
    act(() => { vi.runAllTimers(); });
    expect(focusObjects).toHaveBeenCalledWith(appendedIds());
  });

  it('regression: inserted after another card', () => {
    const { result } = renderHook(useCanvasObjectPlacement, { wrapper });
    act(() => { result.current.pickObject('testPlan', existing.id); vi.runAllTimers(); });
    expect(focusObjects).toHaveBeenCalledWith(appendedIds());
  });

  it('regression: the cards of dropped files, together', () => {
    const { result } = renderHook(() => useCanvasFileIntake({ addAtCenter: vi.fn(), attachmentBytesStrategy: vi.fn() as never, mediaSink: vi.fn() as never, openBrainDock: vi.fn(), seatTeammate: vi.fn() }), { wrapper });
    act(() => { void result.current.addFilesToCanvas([new File(['a'], 'a.txt'), new File(['b'], 'b.txt')], { x: 0, y: 900 }); vi.advanceTimersByTime(0); });
    expect(appendedIds()).toHaveLength(2);
    expect(focusObjects).toHaveBeenCalledWith(appendedIds());
  });

  it('a captured idea does not move the board: the person is still typing into the list', () => {
    const { result } = renderHook(useCanvasObjectPlacement, { wrapper });
    act(() => { result.current.appendAtCenter('idea'); vi.runAllTimers(); });
    expect(focusObjects).not.toHaveBeenCalled();
  });
});
