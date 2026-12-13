import { createContext, useContext, type ReactNode } from 'react';
import { CanvasSitesProvider } from './canvasSites';
import { useCanvasBoard, useCanvasBoardState } from './canvasBoardContext';
import { useCanvasRuntime } from './canvasRuntimeContext';
import { useCanvasSessionControls, useCanvasSessionFacts, useCanvasSessionState } from './chrome/canvasSessionContext';
import { useCanvasSessionActionHandlers } from './chrome/useCanvasSessionActionHandlers';
import { useCanvasSessionActions } from './hooks/useCanvasSessionActions';

type SessionActions = ReturnType<typeof useCanvasSessionActions>;

/**
 * EVERYTHING THE BOARD CAN DO, grouped by concern: `editing`, `interaction`, `intake`, `turns`, `publishing`, `files`, `view`, `resume`,
 * `diagnostics` and `brain` — plus `handlers`, the session action registry's behaviour (the command bar, the phone sheet and the
 * Make-it-real menu all press the same record). A region reads the ONE group it needs; the site publish and the inspector's board
 * are the sites context's (`useCanvasSites`).
 */
export type CanvasActions = Omit<SessionActions, 'publishSite' | 'inspectorValue'> & { handlers: ReturnType<typeof useCanvasSessionActionHandlers> };

const CanvasActionsContext = createContext<CanvasActions | null>(null);

/** The raw provider, for a test that already holds the value. */
export const CanvasActionsValueProvider = CanvasActionsContext.Provider;

/**
 * Builds the actions once — the Brain action queue, the site publish dispatcher, the inspector's board and the action handlers
 * live here, not in the page — and publishes them. It is handed nothing: the host's entry, the board, the session and the
 * canvas's runtime are all read from their providers.
 */
export function CanvasActionsProvider({ children }: { children: ReactNode }) {
  const { publishSite, inspectorValue, ...actions } = useCanvasSessionActions();
  const { sessionId, persistence, requireAccount } = useCanvasSessionFacts();
  const { hasAccount } = useCanvasSessionControls();
  const { setNotice } = useCanvasBoard();
  const { closeActionMenus, liveRoom, talktrackOpen, setTalktrackOpen, presentMode, setPresentMode, drawingMode, setDrawing, shareOpen, setShareOpen, releaseFocus, title } = useCanvasBoardState();
  const { fullscreen, outcomeMetricsOpen, diagnosticsOpen, timeline } = useCanvasSessionState();
  const { toggleFullscreen } = useCanvasRuntime();
  const { undo, redo } = actions.editing;
  const { startCanvasTurn } = actions.turns;
  const { openReleasesPanel, runWorkflow } = actions.publishing;
  const { openOutcomeMetrics, openDiagnostics } = actions.diagnostics;
  const { rosterMembers, seatedAgents } = actions.brain;
  const handlers = useCanvasSessionActionHandlers({
    closeActionMenus, undo, redo, openOutcomeMetrics, outcomeMetricsOpen, openDiagnostics, diagnosticsOpen, walkthroughRef: actions.files.walkthroughRef,
    walkthroughStopCount: actions.files.walkthroughStops.length, toggleFullscreen, fullscreen, liveRoom, hasAccount, talktrackOpen, setTalktrackOpen, runWorkflow, presentMode,
    setPresentMode, drawingMode, setDrawing, shareOpen, setShareOpen, openReleasesPanel, releaseOpen: releaseFocus !== null, timeline, title, sessionId, persistence, requireAccount,
    standup: { members: rosterMembers, agents: seatedAgents, boardProjectId: actions.intake.boardProjectId, ceremonyEnabled: hasAccount, onError: setNotice, onAgentRound: startCanvasTurn },
  });
  return (
    <CanvasActionsContext.Provider value={{ ...actions, handlers }}>
      <CanvasSitesProvider publishSite={publishSite} inspectorValue={inspectorValue}>{children}</CanvasSitesProvider>
    </CanvasActionsContext.Provider>
  );
}

export function useCanvasActions(): CanvasActions {
  const value = useContext(CanvasActionsContext);
  if (!value) throw new Error('useCanvasActions must be read inside CanvasActionsProvider');
  return value;
}
