// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { CreationFlowNode } from '../CreationNode';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useWorldEditing } from './useWorldEditing';

it('regression: moving the whole board on the ground reads each object a fixed number of times', () => {
  const readsPerObject = [30, 100, 300].map((size) => {
    let reads = 0;
    const nodes = Array.from({ length: size }, (_, index) => ({
      get id() { reads += 1; return `n${index}`; },
      type: 'creation', position: { x: 0, y: 0 }, width: 300, height: 200, data: { kind: 'note', title: `N${index}` },
    })) as unknown as CreationFlowNode[];
    const onCanvasNodesChange = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues
      board={{ nodes, selectedIds: [], setSelectedIds: vi.fn(), setSelectedId: vi.fn(), worldCameraRef: { current: null } } as never}
      boardState={{ surface: 'room', drawing: null, canvasGesture: 'pan', t: (key: string) => key } as never}
      session={{ canEdit: true }}
      actions={{ interaction: { onCanvasNodesChange, onConnect: vi.fn() }, intake: {}, editing: {}, view: { framedBoard: { nodes, edges: [], memberIdsOf: () => [] } } } as never}
    >{children}</CanvasTestValues>;
    const { result } = renderHook(() => useWorldEditing(nodes), { wrapper });
    reads = 0;
    result.current!.move(Array.from({ length: size }, (_, index) => ({ id: `object:n${index}`, x: index, z: 0 })));
    expect(onCanvasNodesChange.mock.calls[0]![0]).toHaveLength(size);
    return reads / size;
  });
  expect(readsPerObject[0]).toBeLessThanOrEqual(3);
  expect(new Set(readsPerObject).size).toBe(1);
});
