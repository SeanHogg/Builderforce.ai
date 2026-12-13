import type { ReactNode } from 'react';
import { CanvasBoardStateValueProvider, CanvasBoardValueProvider, type CanvasBoardState, type CanvasBoardValue } from '../canvasBoardContext';
import { CanvasHistoryValueProvider, type CanvasHistoryValue } from '../canvasHistoryContext';
import type { CanvasSessionState } from '../chrome/CanvasSessionHost';
import { CanvasSessionControlsProvider, CanvasSessionProvider, CanvasSessionStateProvider, type CanvasSessionControls, type CanvasSessionFacts } from '../chrome/canvasSessionContext';

import { CanvasHostValueProvider, type CanvasHostValue } from '../canvasHostContext';
import { CanvasRuntimeValueProvider, type CanvasRuntime } from '../canvasRuntimeContext';
import { CanvasActionsValueProvider, type CanvasActions } from '../canvasActionsContext';
import { CanvasChatValueProvider, type CanvasChat } from '../canvasChatContext';
import { CanvasSitesProvider, type CanvasSitesValue } from '../canvasSites';

const noop = () => undefined;

/**
 * THE test provider for a hook whose assertions are about the writes it makes — a spy for `setNodes`, a fixed `nodes` — rather
 * than about real board state. Same contexts `CanvasTestProviders` mounts for real, each filled with inert defaults and
 * overridden field by field, so a test says only the values it cares about. The two STATE contexts (`boardState`,
 * `sessionState`) are mounted only when a test names them — a hook that reads them needs the fields it uses, and says so.
 */
export function CanvasTestValues({ board, boardState, session, sessionState, controls, history, host, runtime, actions, chat, sites, children }: {
  board?: Partial<CanvasBoardValue>;
  boardState?: Partial<CanvasBoardState>;
  session?: Partial<CanvasSessionFacts>;
  sessionState?: Partial<CanvasSessionState>;
  controls?: Partial<CanvasSessionControls>;
  history?: Partial<CanvasHistoryValue>;
  /** The region-level contexts, mounted only when a test names them — a region test says exactly the fields its region reads. */
  host?: Partial<CanvasHostValue>;
  runtime?: Partial<CanvasRuntime>;
  actions?: Partial<CanvasActions>;
  chat?: Partial<CanvasChat>;
  sites?: Partial<CanvasSitesValue>;
  children: ReactNode;
}) {
  const boardValue = {
    nodes: [], setNodes: noop, onNodesChange: noop, setNodesOnScreen: noop,
    edges: [], setEdges: noop, onEdgesChange: noop, setEdgesOnScreen: noop,
    selectedId: null, setSelectedId: noop, selectedIds: [], setSelectedIds: noop, selectedNode: null,
    notice: '', setNotice: noop, noteSaveState: noop,
    flowRef: { current: null }, flowWrapRef: { current: null },
    layoutViewportRef: { current: () => ({ width: 1200, height: 800 }) },
    placeAppendedRef: { current: (_current: unknown, additions: readonly unknown[]) => [...additions] },
    ...board,
  } as unknown as CanvasBoardValue;
  const sessionValue: CanvasSessionFacts = {
    sessionId: 'test-session', persistence: 'local', role: 'owner', canEdit: true, notify: noop, requireAccount: noop as never,
    lens: 'canvas', boardPath: '/create/test-session', ...session,
  };
  const controlsValue = {
    setRole: noop, canRun: true, accountGate: null, setAccountGate: noop, connectedAccountGate: () => true, openAccountGate: noop,
    hasAccount: false, claimingDraft: false, setClaimingDraft: noop, ...controls,
  } as unknown as CanvasSessionControls;
  const historyValue = {
    journalRef: { current: { record: noop, begin: () => noop, entries: () => [] } }, recentJournalEvidence: () => [],
    undoStackRef: { current: [] }, redoStackRef: { current: [] }, historyBaselineRef: { current: null }, historyApplyingRef: { current: false },
    ...history,
  } as unknown as CanvasHistoryValue;
  // Each region-level context wraps `children` only when named, innermost first: sites, chat, actions, runtime, host.
  let regions = children;
  if (sites) regions = <CanvasSitesProvider {...({ publishSite: noop, inspectorValue: {}, ...sites } as unknown as CanvasSitesValue)}>{regions}</CanvasSitesProvider>;
  if (chat) regions = <CanvasChatValueProvider value={chat as CanvasChat}>{regions}</CanvasChatValueProvider>;
  if (actions) regions = <CanvasActionsValueProvider value={actions as CanvasActions}>{regions}</CanvasActionsValueProvider>;
  if (runtime) regions = <CanvasRuntimeValueProvider value={runtime as CanvasRuntime}>{regions}</CanvasRuntimeValueProvider>;
  if (host) regions = <CanvasHostValueProvider value={{ hostSurfaces: undefined, initialSurface: undefined, initialFocusId: null, initialPrompt: null, stageActive: true, onExitToLibrary: undefined, workspaceSwitcher: null, ...host }}>{regions}</CanvasHostValueProvider>;
  const inner = (
    <CanvasHistoryValueProvider value={historyValue}>
      <CanvasSessionProvider value={sessionValue}>
        <CanvasSessionControlsProvider value={controlsValue}>
          {sessionState ? <CanvasSessionStateProvider value={sessionState as CanvasSessionState}>{regions}</CanvasSessionStateProvider> : regions}
        </CanvasSessionControlsProvider>
      </CanvasSessionProvider>
    </CanvasHistoryValueProvider>
  );
  return (
    <CanvasBoardValueProvider value={boardValue}>
      {boardState ? <CanvasBoardStateValueProvider value={boardState as CanvasBoardState}>{inner}</CanvasBoardStateValueProvider> : inner}
    </CanvasBoardValueProvider>
  );
}
