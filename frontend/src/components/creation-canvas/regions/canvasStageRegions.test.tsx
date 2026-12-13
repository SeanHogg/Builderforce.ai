// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

// Leaves are real elsewhere; what is guarded here is that each REGION places them from its providers and hands them the right pieces.
const shell = vi.hoisted(() => vi.fn());
vi.mock('../CanvasProviders', () => ({ CanvasProviders: ({ children }: { children: ReactNode }) => <div data-testid="providers">{children}</div> }));
// The shell takes no props: its mock reads, from the same contexts the real shell reads, the four facts the region test is about.
vi.mock('../stage/CanvasShell', async () => {
  const { useCanvasHost } = await import('../canvasHostContext');
  const { useCanvasSessionFacts } = await import('../chrome/canvasSessionContext');
  const { useSessionDockSlice } = await import('../chrome/canvasSessionSlices');
  const { useCanvasActionGroup } = await import('../canvasActionsContext');
  return {
    CanvasShell: ({ children }: { children: ReactNode }) => {
      const { hostSurfaces } = useCanvasHost();
      const { lens } = useCanvasSessionFacts();
      const { brainDock } = useSessionDockSlice();
      const { brainDockReserved } = useCanvasActionGroup('brain');
      shell({ hosted: !!hostSurfaces, lens, brainDockSide: brainDock.side, brainDockReserved });
      return <div data-testid="shell">{children}</div>;
    },
  };
});
vi.mock('../chrome/CanvasTours', () => ({ CanvasTours: () => <div data-testid="tours" /> }));
vi.mock('../stage/CanvasBoardFlow', () => ({ CanvasBoardFlow: () => <div data-testid="board-flow" /> }));
vi.mock('../stage/CanvasBoardNotices', () => ({ CanvasFrameFocusBar: () => null, CanvasIntakeNotices: () => null, CanvasLargeSessionNotice: () => null, CanvasLoadingSkeleton: () => null }));
vi.mock('../stage/CanvasDrawingToolbar', () => ({ CanvasDrawingToolbar: () => null }));
vi.mock('../stage/CanvasPresentBar', () => ({ CanvasPresentBar: () => null }));
vi.mock('../stage/CanvasSelectionToolbar', () => ({ CanvasSelectionToolbar: () => null }));
vi.mock('../chrome/BoardViewControls', () => ({ BoardViewControls: () => <div data-testid="view-controls" /> }));
vi.mock('./CanvasObjectPanelRegion', () => ({ CanvasObjectPanelRegion: () => <div data-testid="object-panel-region" /> }));
vi.mock('../stage/CanvasSurfaceStage', () => ({ CanvasSurfaceStage: () => <div data-testid="surface-stage" /> }));
vi.mock('../stage/CanvasSidePanels', () => ({ CanvasSidePanels: () => <div data-testid="side-panels" /> }));
vi.mock('../stage/CanvasWorkspaceOverlays', () => ({ CanvasWorkspaceOverlays: () => null }));
vi.mock('../stage/CanvasHistoryPanel', () => ({ CanvasHistoryPanel: () => null }));
vi.mock('../stage/CanvasOutcomeMetricsPanel', () => ({ CanvasOutcomeMetricsPanel: () => null }));
vi.mock('../stage/CanvasSessionPanels', () => ({ CanvasConversationPanel: () => null, CanvasDiagnosticsPanel: () => null }));
vi.mock('../stage/CanvasReviewPanels', () => ({ CanvasChangeSetPanel: () => <div data-testid="changeset" />, CanvasMergePanel: () => null }));
// The dock takes no props: its mock reads the chat placement from context, as the real dock does.
vi.mock('../stage/CanvasBrainDockHost', async () => {
  const { useCanvasChatPlacement } = await import('../canvasChatContext');
  return {
    CanvasBrainDockHost: () => {
      const { brainDockDrawn, promptInBrainPanel } = useCanvasChatPlacement();
      return <div data-testid="dock" data-drawn={String(brainDockDrawn)} data-prompt-in-panel={String(promptInBrainPanel)} />;
    },
  };
});
vi.mock('../stage/CanvasBrainLauncher', () => ({ CanvasBrainLauncher: () => <div data-testid="launcher" /> }));

const { CanvasTestValues } = await import('../testing/CanvasTestValues');
const { CanvasShellRegion } = await import('./CanvasShellRegion');
const { CanvasStageRegion } = await import('./CanvasStageRegion');
const { CanvasPanelsRegion } = await import('./CanvasPanelsRegion');
const { CanvasBrainRegion } = await import('./CanvasBrainRegion');

afterEach(() => { cleanup(); shell.mockClear(); });

const noop = vi.fn();

describe('the stage-side regions render from their providers', () => {
  it('regression: the shell region wraps its children in the providers and shell, and draws tours only when the lens has them, read from context (AE-G089)', () => {
    const values = (tours: boolean) => ({
      boardState: { shellRef: { current: null }, surface: 'graph', setSurface: noop, phase: 'idea', setPhase: noop, phaseReadiness: {}, thinking: false } as never,
      sessionState: { fullscreen: false, brainDock: { side: 'right', open: false } } as never,
      runtime: { lensDef: { tours }, sectionTour: {}, prepareTourStep: noop, currentUserId: null, cardsEditable: true } as never,
      actions: {
        brain: { boardBridge: {}, spacePresence: {}, brainDockReserved: 0 }, files: { runCardActOnObject: noop, walkthroughRef: { current: null }, walkthroughStops: [], revealObject: noop },
        interaction: { openBrainDock: noop }, intake: { appendAtCenter: noop }, turns: { startCanvasTurn: noop }, diagnostics: { buildDiagnostics: noop },
      } as never,
      sites: { publishSite: noop as never },
      host: {},
    });
    render(<CanvasTestValues {...values(false)}><CanvasShellRegion><div data-testid="inside" /></CanvasShellRegion></CanvasTestValues>);
    expect(screen.getByTestId('providers')).toContainElement(screen.getByTestId('shell'));
    expect(screen.getByTestId('shell')).toContainElement(screen.getByTestId('inside'));
    expect(screen.queryByTestId('tours')).toBeNull();
    expect(shell.mock.calls[0]![0]).toMatchObject({ hosted: false, brainDockSide: 'right', brainDockReserved: 0, lens: 'canvas' });
    cleanup();
    render(<CanvasTestValues {...values(true)}><CanvasShellRegion><div /></CanvasShellRegion></CanvasTestValues>);
    expect(screen.getByTestId('tours')).toBeInTheDocument();
  });

  it('regression: the stage region lays the board, the object panel and the surface router inside the board stage, with its children over them, read from context (AE-G089)', () => {
    const view = { fitViewAction: noop, objectsOnScreen: true, framedBoard: { memberIdsOf: noop, edges: [] }, boardFlowNodes: [], canvasNodeTypes: {}, cleanLayout: noop };
    render(
      <CanvasTestValues
        boardState={{ minimapOpen: true, surface: 'graph', surfaceDef: { showsBoard: true }, phoneViewport: false, drawingMode: false, pendingViewportRef: { current: null } } as never}
        sessionState={{ presentStep: 0, brainDock: { side: 'left' } } as never}
        runtime={{ cardsEditable: true, liveMembers: [], presenceSelfId: null, effectiveSelectedIds: [], loadingSession: false } as never}
        actions={{ editing: {}, interaction: {}, intake: {}, view, brain: { brainDockReserved: 360, brainSurface: {} } } as never}
        chat={{ brainDockDrawn: true } as never}
      ><CanvasStageRegion><div data-testid="over" /></CanvasStageRegion></CanvasTestValues>,
    );
    // The REAL board stage: it reads the dock's edge and the reservation from context, so the edge is asserted on its own element.
    const stage = document.querySelector('[data-tour="creation-board"]') as HTMLElement;
    expect(stage).toHaveAttribute('data-brain-side', 'left');
    for (const id of ['view-controls', 'board-flow', 'object-panel-region', 'surface-stage', 'over']) expect(stage).toContainElement(screen.getByTestId(id));
  });

  it('regression: the panels region places the side panels and the change-set review from the session state and actions', () => {
    render(
      <CanvasTestValues
        boardState={{ title: 'Plan', openNodePanel: noop } as never}
        sessionState={{ proposedChanges: [], acceptedProposalIds: new Set() } as never}
        runtime={{ lockBlocked: false, realtimeState: 'live', resolvedScopeMode: 'auto' } as never}
        actions={{ files: {}, intake: {}, turns: { canvasActions: [] }, publishing: {}, diagnostics: {} } as never}
      ><CanvasPanelsRegion /></CanvasTestValues>,
    );
    expect(screen.getByTestId('side-panels')).toBeInTheDocument();
    expect(screen.getByTestId('changeset')).toBeInTheDocument();
  });

  it('regression: the Brain region draws the dock from the chat and places the launcher beside it, read from context (AE-G089)', () => {
    const values = (open: boolean) => ({
      boardState: { presentMode: false, surfaceDef: { brainIsSurface: false }, thinking: false, setPresentMode: noop } as never,
      sessionState: { brainDock: { open, side: 'right' } } as never,
      runtime: { updateBrainDock: noop } as never,
      actions: { brain: { brainPlacement: 'docked', brainNode: null, brainUnreadReplies: 0 }, files: { openHistory: noop } } as never,
      chat: { brainDockDrawn: true, promptInBrainPanel: true, promptMoves: {}, composer: null, conversation: {} } as never,
    });
    render(<CanvasTestValues {...values(false)}><CanvasBrainRegion /></CanvasTestValues>);
    expect(screen.getByTestId('dock')).toHaveAttribute('data-prompt-in-panel', 'true');
    expect(screen.getByTestId('launcher')).toBeInTheDocument();
    cleanup();
    render(<CanvasTestValues {...values(true)}><CanvasBrainRegion /></CanvasTestValues>);
    expect(screen.getByTestId('dock')).toHaveAttribute('data-drawn', 'true');
  });
});
