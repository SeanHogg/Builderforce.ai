// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasObjectPlacement } from './useCanvasObjectPlacement';

/* In the World an object is put where the person points; with no 3D view it goes to the middle, as on the flat board. */
const setNodes = vi.fn();
const openNodeInspector = vi.fn();
const ground = (camera: object | null) => ({ children }: { children: ReactNode }) => (
  <CanvasTestValues
    board={{ nodes: [], setNodes, worldCameraRef: { current: camera } } as never}
    boardState={{ connectionKind: 'reference', openNodeInspector, setObjectPicker: vi.fn(), setPrompt: vi.fn(), t: (key: string) => key, tStep: (key: string) => key } as never}
    sessionState={{ timeline: [] } as never}
    runtime={{ cardsEditable: true, localizedTourDefaults: () => ({}) } as never}
  >{children}</CanvasTestValues>
);
const added = () => (setNodes.mock.calls[0]![0] as (nodes: unknown[]) => Array<{ id: string; position: object; data: { kind: string } }>)([])[0]!;

beforeEach(() => { setNodes.mockClear(); openNodeInspector.mockClear(); });

it('regression: a pick over the World\'s ground waits for the spot, and is put exactly there', () => {
  const { result } = renderHook(useCanvasObjectPlacement, { wrapper: ground({}) });
  act(() => result.current.pickObject('note'));
  expect(setNodes).not.toHaveBeenCalled();
  expect(result.current.placing).toMatchObject({ choice: 'note', kind: 'note', size: { width: expect.any(Number), height: expect.any(Number) } });
  act(() => result.current.placeChoiceAt('note', { x: 640, y: 220 }));
  expect(added()).toMatchObject({ position: { x: 640, y: 220 }, data: { kind: 'note' } });
  expect(openNodeInspector).toHaveBeenCalledWith(added().id);
  act(() => result.current.cancelPlacing());
  expect(result.current.placing).toBeNull();
});

it('goes straight to the middle where no ground is drawn', () => {
  const { result } = renderHook(useCanvasObjectPlacement, { wrapper: ground(null) });
  act(() => result.current.pickObject('note'));
  expect(result.current.placing).toBeNull();
  expect(added().data.kind).toBe('note');
});
