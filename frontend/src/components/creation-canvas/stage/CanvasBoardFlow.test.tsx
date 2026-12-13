// @vitest-environment jsdom
import { useEffect, useState, type ReactNode } from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const flowRenders = vi.hoisted(() => vi.fn());
vi.mock('@xyflow/react', () => ({
  ReactFlow: ({ children }: { children: ReactNode }) => { flowRenders(); return <div data-testid="flow">{children}</div>; },
  Background: () => null,
  BackgroundVariant: { Dots: 'dots' },
  MarkerType: { ArrowClosed: 'arrowclosed' },
}));
vi.mock('@/components/canvas/CanvasCommands', () => ({ CANVAS_FIT_MIN_ZOOM: 0.1, CanvasCommands: () => null }));
vi.mock('../RemoteCursors', () => ({ RemoteCursors: () => null }));
vi.mock('../phase/PhaseGhostCard', () => ({ PhaseGhostCard: () => null }));

const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { BrainSurfaceProvider, useBrainSurface } = await import('../brainSurfaceContext');
const { CanvasBoardFlow } = await import('./CanvasBoardFlow');

afterEach(() => { cleanup(); flowRenders.mockClear(); });

const noop = () => undefined;
// Every value the board flow reads is a CONSTANT here: the harness re-renders only the Brain provider's own state, exactly like a stream tick.
type TestValues = Parameters<typeof CanvasTestValues>[0];
const board: NonNullable<TestValues['board']> = { nodes: [], edges: [], flowRef: { current: null }, flowWrapRef: { current: null }, layoutViewportRef: { current: () => ({ width: 1, height: 1, narrow: false }) }, placeAppendedRef: { current: (_current, additions) => [...additions] } };
const boardState = { minimapOpen: false, setMinimapOpen: noop, drawingMode: false, pendingViewportRef: { current: null }, surfaceDef: { showsBoard: true } } as never;
const runtime: NonNullable<TestValues['runtime']> = { liveMembers: [], presenceSelfId: null };
const interaction = { onCanvasNodesChange: noop, onConnect: noop, connectionProps: {}, onNodeClick: noop, onSelectionChange: noop, clearSelection: noop, onViewportChange: noop, interactionProps: {} };
const framedBoard = { edges: [] };
const view = { boardFlowNodes: [], framedBoard, canvasNodeTypes: {}, cleanLayout: noop };

const handles: { tick: (reply: string) => void; setRoom: (next: { livePresence: unknown; realtimeState: string; liveMembers: unknown[] }) => void } = { tick: noop, setRoom: noop };
const readerRenders = vi.fn();
function BrainReader() {
  readerRenders(useBrainSurface()?.messages.length);
  return null;
}
/** What `CanvasStageRegion` does: the streaming Brain surface is published ABOVE the board flow, which itself takes no props. */
function StreamingStage() {
  const [messages, setMessages] = useState<unknown[]>([]);
  useEffect(() => { handles.tick = (reply) => setMessages((current) => [...current, reply]); }, []);
  return <BrainSurfaceProvider value={{ messages } as never}><CanvasBoardFlow /><BrainReader /></BrainSurfaceProvider>;
}

describe('the board flow reads its props from context', () => {
  it('regression: a Brain stream update re-renders the Brain readers and does not re-render CanvasBoardFlow (AE-G089)', () => {
    render(<CanvasTestValues board={board} boardState={boardState} runtime={runtime} actions={{ interaction, view } as never}><StreamingStage /></CanvasTestValues>);
    expect(flowRenders).toHaveBeenCalledTimes(1);
    const readerBefore = readerRenders.mock.calls.length;
    act(() => handles.tick('first word'));
    act(() => handles.tick('second word'));
    expect(readerRenders.mock.calls.length).toBe(readerBefore + 2);
    expect(readerRenders).toHaveBeenLastCalledWith(2);
    expect(flowRenders).toHaveBeenCalledTimes(1);
  });

  it('regression: livePresence and realtimeState changes in the room do NOT re-render the flow; liveMembers changing does', () => {
    const noMembers: unknown[] = [];
    const oneMember: unknown[] = [{ userId: 'u2' }];
    const flow = <CanvasBoardFlow />;
    function RoomHarness() {
      const [room, set] = useState<{ livePresence: unknown; realtimeState: string; liveMembers: unknown[] }>({ livePresence: {}, realtimeState: 'connecting', liveMembers: noMembers });
      useEffect(() => { handles.setRoom = set; }, [set]);
      return (
        <CanvasTestValues board={board} boardState={boardState} runtime={{ livePresence: room.livePresence, realtimeState: room.realtimeState, liveMembers: room.liveMembers, presenceSelfId: null } as NonNullable<TestValues['runtime']>} actions={{ interaction, view } as never}>
          {flow}
        </CanvasTestValues>
      );
    }
    render(<RoomHarness />);
    expect(flowRenders).toHaveBeenCalledTimes(1);
    act(() => handles.setRoom({ livePresence: { u2: { x: 1 } }, realtimeState: 'connecting', liveMembers: noMembers }));
    act(() => handles.setRoom({ livePresence: { u2: { x: 1 } }, realtimeState: 'open', liveMembers: noMembers }));
    expect(flowRenders).toHaveBeenCalledTimes(1);
    act(() => handles.setRoom({ livePresence: { u2: { x: 1 } }, realtimeState: 'open', liveMembers: oneMember }));
    expect(flowRenders).toHaveBeenCalledTimes(2);
  });
});
