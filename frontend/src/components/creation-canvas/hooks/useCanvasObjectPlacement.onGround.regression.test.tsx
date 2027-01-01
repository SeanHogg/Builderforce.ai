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
const setSurface = vi.fn();
const clearOpenPanel = vi.fn();
const ground = (camera: object | null, view: object = {}) => function Ground({ children }: { children: ReactNode }) {
  return <CanvasTestValues
    board={{ nodes: [], setNodes, worldCameraRef: { current: camera } } as never}
    boardState={{ connectionKind: 'reference', openNodeInspector, setObjectPicker: vi.fn(), setPrompt: vi.fn(), t: (key: string) => key, tStep: (key: string) => key, setSurface, ...view } as never}
    sessionState={{ timeline: [], clearOpenPanel } as never}
    runtime={{ cardsEditable: true, localizedTourDefaults: () => ({}) } as never}
  >{children}</CanvasTestValues>;
};
const added = () => (setNodes.mock.calls[0]![0] as (nodes: unknown[]) => Array<{ id: string; position: object; data: { kind: string } }>)([])[0]!;

beforeEach(() => { vi.clearAllMocks(); });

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

it('regression: on a phone a pick clears the panel over the ground, so the spot can be pressed', () => {
  const { result } = renderHook(useCanvasObjectPlacement, { wrapper: ground({}, { phoneViewport: true, surface: 'ideas', surfaceOrigin: 'room' }) });
  act(() => result.current.pickObject('note'));
  expect(clearOpenPanel).toHaveBeenCalledOnce();
  expect(setSurface).toHaveBeenCalledWith('room');
  expect(result.current.placing).toMatchObject({ choice: 'note' });
});

it('on a phone already on the ground a pick leaves the surface as it is', () => {
  const { result } = renderHook(useCanvasObjectPlacement, { wrapper: ground({}, { phoneViewport: true, surface: 'room', surfaceOrigin: null }) });
  act(() => result.current.pickObject('note'));
  expect(setSurface).not.toHaveBeenCalled();
  expect(result.current.placing).toMatchObject({ choice: 'note' });
});

it('on a wider screen the panel stays open beside the ground', () => {
  const { result } = renderHook(useCanvasObjectPlacement, { wrapper: ground({}, { phoneViewport: false, surface: 'ideas', surfaceOrigin: 'room' }) });
  act(() => result.current.pickObject('note'));
  expect(clearOpenPanel).not.toHaveBeenCalled();
  expect(setSurface).not.toHaveBeenCalled();
});

it('goes straight to the middle where no ground is drawn', () => {
  const { result } = renderHook(useCanvasObjectPlacement, { wrapper: ground(null) });
  act(() => result.current.pickObject('note'));
  expect(result.current.placing).toBeNull();
  expect(added().data.kind).toBe('note');
});
