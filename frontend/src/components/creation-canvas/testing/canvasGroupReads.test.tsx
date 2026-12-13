// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../useCanvasStandupAction', () => ({ useCanvasStandupAction: () => ({ run: vi.fn(), active: false, disabled: false }) }));

const { useCanvasRuntimeState } = await import('../canvasRuntimeState');
const { CanvasInspectorBoard, useInspectorBindings } = await import('../inspector/inspectorContext');
const { CanvasHandlersProvider, useCanvasHandlers } = await import('../chrome/useCanvasSessionActionHandlers');
const { CanvasTestValues } = await import('./CanvasTestValues');

describe('what used to be carried is read from the published providers', () => {
  it('regression: the runtime state (members, loading, relay) is read from its provider and fails loudly outside it', () => {
    expect(() => renderHook(() => useCanvasRuntimeState())).toThrow(/CanvasRuntimeStateProvider/);
  });

  it('regression: the inspector board is built beside its provider from the published action groups — each action bound to the inspected node', () => {
    const setEdges = vi.fn();
    const runWorkflow = vi.fn();
    const openBrainDock = vi.fn();
    const startCanvasTurn = vi.fn();
    const openEvermindTraining = vi.fn();
    const tailorResumeFromNode = vi.fn();
    const publishSite = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <CanvasTestValues
        board={{ setEdges, edges: [{ id: 'e1' }, { id: 'e2' }] } as never}
        boardState={{ inspectorFocus: null, brainTrace: [], creatingBuild: false, t: (key: string) => key } as never}
        sessionState={{ timeline: [] }}
        runtime={{ members: [], lockBlocked: false, updateNodeData: vi.fn(), updateWebsiteViewport: vi.fn() }}
        sites={{ publishSite }}
        actions={{
          interaction: { openBrainDock, openBuiltinAgentSurface: vi.fn() }, intake: { openEvermindTraining, convertObjectToDiagram: vi.fn() }, publishing: { runWorkflow },
          turns: { startCanvasTurn }, files: { exportArtifact: vi.fn() }, resume: { tailorResumeFromNode },
        } as never}
      ><CanvasInspectorBoard>{children}</CanvasInspectorBoard></CanvasTestValues>
    );
    const { result } = renderHook(() => useInspectorBindings('n1'), { wrapper });
    result.current.onRun();
    expect(runWorkflow).toHaveBeenCalledWith('n1');
    result.current.onPublishWebsite();
    expect(publishSite).toHaveBeenCalledWith('n1');
    result.current.onAskBrain('why');
    expect(openBrainDock).toHaveBeenCalledTimes(1);
    expect(startCanvasTurn).toHaveBeenCalledWith('why');
    result.current.onTrainEvermind();
    expect(openEvermindTraining).toHaveBeenCalledTimes(1);
    result.current.onResumeTailor('n1', 'shorter');
    expect(tailorResumeFromNode).toHaveBeenCalledWith('n1', 'shorter');
    result.current.onRemoveConnection('e1');
    const update = setEdges.mock.calls[0]![0] as (current: Array<{ id: string }>) => Array<{ id: string }>;
    expect(update([{ id: 'e1' }, { id: 'e2' }])).toEqual([{ id: 'e2' }]);
  });

  it('regression: the session action handlers read their groups themselves — pressing undo closes the sheet and undoes, and the guide withdraws on a small board', () => {
    const undo = vi.fn();
    const closeActionMenus = vi.fn();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <CanvasTestValues
        boardState={{
          closeActionMenus, shareOpen: false, setShareOpen: vi.fn(), liveRoom: null, presentMode: false, setPresentMode: vi.fn(), talktrackOpen: false, setTalktrackOpen: vi.fn(),
          releaseFocus: null, drawingMode: false, setDrawing: vi.fn(), title: 'Board',
        } as never}
        sessionState={{ fullscreen: false, outcomeMetricsOpen: false, diagnosticsOpen: false, timeline: [] }}
        runtime={{ toggleFullscreen: vi.fn() }}
        actions={{
          editing: { undo, redo: vi.fn() }, turns: { startCanvasTurn: vi.fn() }, publishing: { openReleasesPanel: vi.fn(), runWorkflow: vi.fn() },
          diagnostics: { openOutcomeMetrics: vi.fn(), openDiagnostics: vi.fn() }, brain: { rosterMembers: [], seatedAgents: [] },
          files: { walkthroughRef: { current: null }, walkthroughStops: [] }, intake: { boardProjectId: null },
        } as never}
      ><CanvasHandlersProvider>{children}</CanvasHandlersProvider></CanvasTestValues>
    );
    const { result } = renderHook(() => useCanvasHandlers(), { wrapper });
    result.current.undo.run();
    expect(closeActionMenus).toHaveBeenCalledTimes(1);
    expect(undo).toHaveBeenCalledTimes(1);
    expect(result.current.walkthrough.available).toBe(false);
  });
});
