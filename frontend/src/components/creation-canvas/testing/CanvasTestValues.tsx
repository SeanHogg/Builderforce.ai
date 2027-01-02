import { useMemo, useState, type ReactNode } from 'react';
import type { CanvasBoardValue } from '../canvasBoardContext';
import { CanvasBoardValueProvider } from '../canvasBoardSlices';
import { CanvasHistoryValueProvider, type CanvasHistoryValue } from '../canvasHistoryContext';
import type { CanvasSessionState } from '../chrome/CanvasSessionHost';
import { CanvasSessionControlsProvider, CanvasSessionProvider, type CanvasSessionControls, type CanvasSessionFacts } from '../chrome/canvasSessionContext';
import { CanvasSessionStateProvider } from '../chrome/canvasSessionSlices';
import { CanvasHandlersValueProvider } from '../chrome/useCanvasSessionActionHandlers';
import { CanvasHostValueProvider, type CanvasHostValue } from '../canvasHostContext';
import { CanvasRuntimeValueProvider, type CanvasRuntime } from '../canvasRuntimeContext';
import { CanvasActionsValueProvider, CanvasSitesProvider, type CanvasActions, type CanvasSitesValue } from '../canvasActionsContext';
import { CanvasChatValueProvider, type CanvasChat } from '../canvasChatContext';
import { CanvasInspectorProvider, type CanvasInspectorValue } from '../inspector/inspectorContext';
import { BOARD_GROUPS, BOARD_STATE_GROUPS, CHAT_GROUPS, RUNTIME_GROUPS, SESSION_GROUPS, groupFlat, type Flat } from './flatGroups';

const noop = () => undefined;

/**
 * THE test provider for a hook whose assertions are about the writes it makes — a spy for `setNodes`, a fixed `nodes` — rather
 * than about real board state. Same contexts `CanvasTestProviders` mounts for real, each filled with inert defaults and
 * overridden field by field, so a test says only the values it cares about. A test writes its values FLAT (`{ prompt, setPrompt }`);
 * `flatGroups` files them under the groups the providers publish. The STATE contexts (`boardState`, `sessionState`) are mounted
 * only when a test names them — a hook that reads them needs the fields it uses, and says so.
 */
export function CanvasTestValues({ board, boardState, session, sessionState, controls, history, host, runtime, actions, chat, sites, inspector, children }: {
  board?: Flat<Pick<CanvasBoardValue, keyof typeof BOARD_GROUPS>>;
  boardState?: Flat<Omit<CanvasBoardValue, keyof typeof BOARD_GROUPS>>;
  session?: Partial<CanvasSessionFacts>;
  sessionState?: Flat<CanvasSessionState>;
  controls?: Partial<CanvasSessionControls>;
  history?: Partial<CanvasHistoryValue>;
  /** The region-level contexts, mounted only when a test names them — a region test says exactly the fields its region reads. */
  host?: Partial<CanvasHostValue>;
  runtime?: Flat<CanvasRuntime>;
  /** The action groups; `handlers` (the session action registry's behaviour) is its own context and is mounted when named. */
  actions?: Partial<CanvasActions> & { handlers?: Parameters<typeof CanvasHandlersValueProvider>[0]['value'] };
  chat?: Flat<CanvasChat>;
  /** The sites context (the publish dispatcher). `inspectorValue` is accepted here for the tests that predate the inspector's own context, and is mounted there. */
  sites?: Partial<CanvasSitesValue> & { inspectorValue?: CanvasInspectorValue };
  /** The inspector's own context (`inspectorContext`). */
  inspector?: CanvasInspectorValue;
  children?: ReactNode;
}) {
  // The card open in the World's side panel really opens, unless a test fixes it.
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const boardFlat = {
    nodes: [], setNodes: noop, onNodesChange: noop, setNodesOnScreen: noop,
    edges: [], setEdges: noop, onEdgesChange: noop, setEdgesOnScreen: noop,
    selectedId: null, setSelectedId: noop, selectedIds: [], setSelectedIds: noop, selectedNode: null,
    notice: '', setNotice: noop, noteSaveState: noop,
    worldCameraRef: { current: null }, flowWrapRef: { current: null },
    layoutViewportRef: { current: () => ({ width: 1200, height: 800 }) },
    placeAppendedRef: { current: (_current: unknown, additions: readonly unknown[]) => [...additions] },
    ...board,
  };
  const boardValue = { ...groupFlat(BOARD_GROUPS, boardFlat), ...(boardState ? groupFlat(BOARD_STATE_GROUPS, { street: null, setStreet: noop, ...boardState }) : {}) } as unknown as CanvasBoardValue;
  // Memoised on the caller's `session`, like the real host: a plain Provider re-renders EVERY reader whenever its value's identity changes.
  const sessionValue = useMemo<CanvasSessionFacts>(() => ({
    sessionId: 'test-session', persistence: 'local', role: 'owner', canEdit: true, notify: noop, requireAccount: noop as never,
    lens: 'canvas', boardPath: '/create/test-session', ...session,
  }), [session]);
  const controlsValue = {
    setRole: noop, canRun: true, accountGate: null, setAccountGate: noop, connectedAccountGate: () => true, openAccountGate: noop,
    hasAccount: false, claimingDraft: false, setClaimingDraft: noop, ...controls,
  } as unknown as CanvasSessionControls;
  const historyValue = {
    journalRef: { current: { record: noop, begin: () => noop, entries: () => [] } }, recentJournalEvidence: () => [],
    undoStackRef: { current: [] }, redoStackRef: { current: [] }, droppedStepsRef: { current: 0 }, historyBaselineRef: { current: null }, historyApplyingRef: { current: false },
    storePendingStepRef: { current: null }, readHistory: () => ({ undoDepth: 0, actions: [] }), lastStep: () => 0,
    ...history,
  } as unknown as CanvasHistoryValue;
  // Each region-level context wraps `children` only when named, innermost first: sites, chat, handlers, actions, runtime, host.
  let regions = children;
  const inspectorValue = inspector ?? sites?.inspectorValue;
  if (inspectorValue || sites) regions = <CanvasInspectorProvider value={inspectorValue ?? ({} as CanvasInspectorValue)}>{regions}</CanvasInspectorProvider>;
  if (sites) regions = <CanvasSitesProvider {...({ publishSite: noop, ...sites } as unknown as CanvasSitesValue)}>{regions}</CanvasSitesProvider>;
  if (chat) regions = <CanvasChatValueProvider value={groupFlat(CHAT_GROUPS, chat) as unknown as CanvasChat}>{regions}</CanvasChatValueProvider>;
  if (actions?.handlers) regions = <CanvasHandlersValueProvider value={actions.handlers}>{regions}</CanvasHandlersValueProvider>;
  if (actions) regions = <CanvasActionsValueProvider value={actions as CanvasActions}>{regions}</CanvasActionsValueProvider>;
  if (runtime) regions = <CanvasRuntimeValueProvider value={groupFlat(RUNTIME_GROUPS, { effectiveSelectedIds: [], ...runtime }) as unknown as CanvasRuntime}>{regions}</CanvasRuntimeValueProvider>;
  if (host) regions = <CanvasHostValueProvider value={{ hostSurfaces: undefined, initialSurface: undefined, initialFocusId: null, initialPrompt: null, stageActive: true, onExitToLibrary: undefined, workspaceSwitcher: null, ...host }}>{regions}</CanvasHostValueProvider>;
  const inner = (
    <CanvasHistoryValueProvider value={historyValue}>
      <CanvasSessionProvider value={sessionValue}>
        <CanvasSessionControlsProvider value={controlsValue}>
          {sessionState ? <CanvasSessionStateProvider value={groupFlat(SESSION_GROUPS, { openCardId, setOpenCardId, ...sessionState }) as unknown as CanvasSessionState}>{regions}</CanvasSessionStateProvider> : regions}
        </CanvasSessionControlsProvider>
      </CanvasSessionProvider>
    </CanvasHistoryValueProvider>
  );
  return <CanvasBoardValueProvider value={boardValue}>{inner}</CanvasBoardValueProvider>;
}
