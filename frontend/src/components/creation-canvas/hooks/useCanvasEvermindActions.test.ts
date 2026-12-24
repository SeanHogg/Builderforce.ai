import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const evaluateModel = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ nodes: [] as Array<Record<string, unknown>>, setNodes: vi.fn(), setEdges: vi.fn(), setNotice: vi.fn() }));
const t = (key: string, values?: Record<string, unknown>) => `T:${key}${values ? JSON.stringify(values) : ''}`;

vi.mock('@/lib/modelStudio/webModelStudioClient', () => ({ webModelStudioClient: { evaluateModel } }));
vi.mock('../canvasBoardSlices', () => ({
  useCanvasFlowRefs: () => ({ flowRef: { current: null }, placeAppendedRef: { current: (_b: unknown, n: unknown) => n } }),
  useCanvasFocusSlice: () => ({ setTrainingFocus: vi.fn() }),
  useCanvasGraph: () => ({ nodes: state.nodes, setNodes: state.setNodes, setEdges: state.setEdges }),
  useCanvasI18nSlice: () => ({ t }),
  useCanvasNoticeWriters: () => ({ setNotice: state.setNotice }),
  useCanvasPanelsSlice: () => ({ openNodeInspector: vi.fn() }),
  useCanvasSelection: () => ({ selectedNode: state.nodes[0], setSelectedId: vi.fn(), setSelectedIds: vi.fn() }),
  useCanvasViewSlice: () => ({ setEvermindLiveByNodeId: vi.fn() }),
}));
vi.mock('../chrome/canvasSessionContext', () => ({ useCanvasSessionFacts: () => ({ sessionId: 's', persistence: 'server' }) }));
vi.mock('@/lib/projectEvermindApi', () => ({ getProjectEvermindContributions: vi.fn(), getProjectEvermindHead: vi.fn() }));

import { useCanvasEvermindActions } from './useCanvasEvermindActions';

describe('useCanvasEvermindActions.evaluateEvermind', () => {
  it('regression: the evaluation card title, Overall label and edge label come from the catalog, not English literals', async () => {
    state.nodes = [{ id: 'e1', position: { x: 0, y: 0 }, data: { kind: 'evermind', title: 'Bot', trainingJobId: 'j1' } }];
    evaluateModel.mockResolvedValueOnce({ status: 'done', scored: true, score: 0.9, details: 'd', metrics: {} });
    const { result } = renderHook(() => useCanvasEvermindActions());
    await act(async () => { result.current.evaluateEvermind(); await Promise.resolve(); await Promise.resolve(); });

    const setNodes = state.setNodes.mock.calls[0]![0] as (c: unknown[]) => Array<{ data: { title: string; results: Array<{ label: string }> } }>;
    const created = setNodes([])[0]!;
    expect(created.data.title).toBe('T:evalCardTitle{"title":"Bot"}');
    expect(created.data.results[0]!.label).toBe('T:evalLabelOverall');
    const setEdges = state.setEdges.mock.calls[0]![0] as (c: unknown[]) => Array<{ label: string }>;
    expect(setEdges([])[0]!.label).toBe('T:evalEdgeLabel');
  });

  it("regression: a Viewer's refused evaluation (roleRequired) shows the shared role sentence, never the bare code", async () => {
    const { StudioError } = await import('@builderforce/model-studio');
    state.nodes = [{ id: 'e1', position: { x: 0, y: 0 }, data: { kind: 'evermind', title: 'Bot', trainingJobId: 'j1' } }];
    state.setNotice.mockClear();
    evaluateModel.mockRejectedValueOnce(new StudioError('roleRequired'));
    const { result } = renderHook(() => useCanvasEvermindActions());
    await act(async () => { result.current.evaluateEvermind(); await new Promise((resolve) => setTimeout(resolve, 0)); });

    expect(state.setNotice).toHaveBeenLastCalledWith('common.requiresDeveloperRole');
  });
});
