import '@/lib/canvasKindSettings.outreach';
import { fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { CanvasBoardBridgeProvider } from '../canvasBoardBridge';
import type { CreationFlowNode } from '../CreationNode';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasInterior } from './useCanvasInterior';

const nodes = [
  { id: 'mail', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'emailCampaign', title: 'Spring mail' } },
  { id: 'hidden', type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: 'Put away' } },
] as unknown as CreationFlowNode[];

const patch = vi.fn();
const wrapper = (edits: object | null) => function Board({ children }: { children: ReactNode }) {
  return (
    <CanvasTestValues board={{ nodes, edges: [] } as never}>
      <CanvasBoardBridgeProvider value={{ objects: nodes, edits } as never}>{children}</CanvasBoardBridgeProvider>
    </CanvasTestValues>
  );
};

describe('the open board in the World', () => {
  it('regression: a part edited from inside writes through the board\'s own path', () => {
    const { result } = renderHook(() => useCanvasInterior([nodes[0]!], 1), { wrapper: wrapper({ patch }) });
    render(<>{result.current.editor!('object:mail', 'offer', 'Offer')}</>);
    fireEvent.change(screen.getByLabelText('Offer'), { target: { value: 'Two for one' } });
    expect(patch).toHaveBeenCalledWith('mail', { offer: 'Two for one' });
  });

  it('a viewer who cannot edit gets no editor, and an object not standing in the World has no place', () => {
    const { result } = renderHook(() => useCanvasInterior([nodes[0]!], 1), { wrapper: wrapper(null) });
    expect(result.current.editor!('object:mail', 'offer', 'Offer')).toBeNull();
    expect(result.current.placeOf('mail')).toBe('object:mail');
    expect(result.current.placeOf('hidden')).toBeNull();
  });
});
