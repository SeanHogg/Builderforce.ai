import { useCallback, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRunSnapshot } from '@seanhogg/builderforce-brain-embedded';
import { UNNAMED_SESSION, type CreationConnectionKind } from '@builderforce/creation-canvas-contract';
import { canvasLayoutViewport } from '@/lib/canvasGridFit';
import type { ChatModelSelection } from '@/components/ChatInput';
import { DEFAULT_BOARD_CAMERA } from '@/domains/canvas/infrastructure/localFirst/boardCamera';
import { useToast } from '@/components/ToastProvider';
import { useFormat } from '@/i18n/useFormat';
import { useErrorText } from '@/i18n/useErrorMessage';
import { useCanvasLiveRoom } from '@/lib/live/useCanvasLiveRoom';
import { type ConnectionStyle, DEFAULT_CONNECTION_STYLE } from '@/lib/canvasConnectionStyle';
import { guestSettings } from '@/lib/brain/hooks/useGuestComposer';
import { sessionHasApp } from '@/lib/canvasSessionApp';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { useChatModelOptions } from '@/lib/useLlmModels';
import { usePhoneViewport } from '@/lib/usePhoneViewport';
import type { CreationTemplate as ServerCreationTemplate } from '@/lib/builderforceApi';
import type { CreationFlowNode } from './CreationNode';
import type { CanvasSurfaceNodes } from './CanvasSurfaceRouter';
import { canvasRunKey } from './brainTurn/canvasRunKey';
import type { BoardCamera } from './boardCamera';
import { CanvasBoardValueProvider } from './canvasBoardSlices';
import type { ConnectingState, FramePreset, MergeReview, OpenStreet } from './canvasBoardTypes';
import { initialEdges, initialNodes } from './canvasSeed';
import { placeAppendedCanvasNodes } from './creationCanvasLayout';
import type { DrawingPreferences } from './drawingPreferences';
import { useSessionEdgesState, useSessionNodesState } from './sessionBoardWriters';
import type { CreationNodeData } from './types';
import type { CanvasScopeMode } from './chrome/CanvasScopeChip';
import { useInviteDraft } from './chrome/CanvasInviteSheet';
import { useCanvasTemplateBrowser } from './chrome/CanvasTemplateMenu';
import { useCanvasChromeMenus } from './chrome/useCanvasChromeMenus';
import { useBoardSelection } from './hooks/useBoardSelection';
import { useBrainRunStartedAt } from './hooks/useBrainRunStartedAt';
import { useCanvasChromeBands } from './hooks/useCanvasChromeBands';
import { useCanvasFocusState } from './hooks/useCanvasFocusState';
import { useCanvasLiveSessionControls } from './hooks/useCanvasLiveSessionControls';
import { useCanvasNodePanels } from './hooks/useCanvasNodePanels';
import { useCanvasNotice } from './hooks/useCanvasNotice';
import { useCanvasSurfaceState } from './hooks/useCanvasSurfaceState';
import { useCanvasTranslators } from './hooks/useCanvasTranslators';
import { useCanvasTurnGate } from './hooks/useCanvasTurnGate';
import { useCanvasTurnRefs } from './hooks/useCanvasTurnRefs';
import { useHoldReloadWhileUnsaved } from './hooks/useHoldReloadWhileUnsaved';
import { useLatestRef } from './hooks/useLatestRef';

/**
 * THE BOARD — what every action that touches the board reads, published as GROUPS (`canvasBoardSlices` reads one each): the objects
 * and connections, what is selected, the pill that reports what happened, how a new object is placed against the rest
 * (`useBoardGraph`) — and, from `useBoardState`, everything else the canvas's own state holds. The leaf hooks read it themselves
 * instead of being handed fifteen of its fields each.
 *
 * Deliberately not here: the session (`canvasSessionContext`), the panels' session state. Those change for other reasons.
 */
export type CanvasBoardValue = ReturnType<typeof useBoardState> & ReturnType<typeof useBoardGraph>;

/** What the provider is keyed and seeded by: the entry the host asked for, never read again once the state exists. */
interface BoardEntry {
  sessionId: string; persistence: 'local' | 'server'; initialShareOpen: boolean; initialPresent: boolean;
  initialModelComparisonIds: readonly string[]; hostSurfaces: CanvasSurfaceNodes | undefined; initialSurface: CanvasSurfaceId | undefined;
}

/**
 * The refs the board shares — what async readers and callbacks read without being a dependency — and the revision they guard.
 * The presence relay is NOT here: it needs the shared room, which the canvas owns.
 */
function useBoardRefs(flowWrapRef: RefObject<HTMLDivElement | null>) {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const hydratedRef = useRef(false);
  const revisionRef = useRef(1);
  /** The revision as the diagnostics panel shows it. Every write goes through `commitRevision`: the ref for the async readers, this for the render. */
  const [revision, setRevision] = useState(1);
  const commitRevision = useCallback((next: number) => {
    revisionRef.current = next;
    setRevision(next);
  }, []);
  /**
   * "Bring that object forward", reachable from the callbacks declared ABOVE the one that implements it. `revealObject` needs the
   * surface switcher and the camera and so is defined late; `seatTeammate` needs it and is defined early. A ref rather than
   * reordering two thousand lines of callbacks, and rather than a second hand-rolled select-and-fit that would drift from the real one.
   */
  const revealObjectRef = useRef<(objectId: string) => void>(() => undefined);
  const { composerDockRef, topChromeSpaceRef } = useCanvasChromeBands({ boardRef: flowWrapRef, shellRef });
  const { inFlightRequestRef, inFlightUseCaseIdRef, turnScopeRef, turnToolCallsRef } = useCanvasTurnRefs();
  const lastSavedGraphRef = useRef('');
  const currentGraphRef = useRef('');
  const saveInFlightRef = useRef(false);
  // A stale-chunk reload never takes the board's unsaved work with it (the notice instead).
  useHoldReloadWhileUnsaved({ currentGraphRef, lastSavedGraphRef, saveInFlightRef });
  return {
    revision: { revision },
    refs: {
      shellRef, hydratedRef, revisionRef, commitRevision, revealObjectRef, composerDockRef, topChromeSpaceRef,
      inFlightRequestRef, inFlightUseCaseIdRef, turnScopeRef, turnToolCallsRef,
      lastSavedGraphRef, sessionOpenCorrelationRef: useRef(crypto.randomUUID()), currentGraphRef, saveInFlightRef,
      activePresenceInitializedRef: useRef(false), activeMemberIdsRef: useRef<Set<string>>(new Set()), viewportRef: useRef({ ...DEFAULT_BOARD_CAMERA }),
      cursorRef: useRef<{ x: number; y: number } | null>(null),
      /** The live socket, when it is open — the channel pointer frames go out on. */
      liveSocketRef: useRef<WebSocket | null>(null),
      /** Where the World opens once its ground is there (`useWorldCamera`): the camera the board was left with, and the object asked for, which goes first. */
      pendingViewportRef: useRef<{ x: number; y: number; zoom: number } | null>(null),
      pendingFocusRef: useRef<string | null>(null),
      initialPromptSubmittedRef: useRef(false), modelComparisonStartedRef: useRef(false), autoApplyRef: useRef(true),
    },
  };
}

/**
 * The canvas's own state: what is open, the pen in hand, the prompt and the Brain turn in flight — declared once, owned by the
 * provider, read by whichever hook or region acts on it. The board itself (objects, connections, selection) is `CanvasBoardValue`.
 */
function useBoardState({ sessionId, persistence, initialShareOpen, initialPresent, initialModelComparisonIds, hostSurfaces, initialSurface, nodes, selectedId, flowWrapRef }: BoardEntry & {
  nodes: CreationFlowNode[]; selectedId: string | null; flowWrapRef: RefObject<HTMLDivElement | null>;
}) {
  const fmt = useFormat();
  /** The board's language — recorded on content minted INTO the board (the worked course's `language`), alongside the copy `canvasText` mints in it. */
  const locale = useLocale();
  const translators = useCanvasTranslators();
  const errorText = useErrorText();
  const router = useRouter();
  const { composerId: canvasComposerId, ...turnGate } = useCanvasTurnGate({ sessionId, t: translators.t });
  const toast = useToast();
  const [evermindLiveByNodeId, setEvermindLiveByNodeId] = useState<Record<string, Partial<CreationNodeData>>>({});
  /** Which inspector section a wide panel was opened AT — set together with, and read together with, the panel state. */
  const [inspectorFocus, setInspectorFocus] = useState<'knowledge' | 'test' | 'evaluation' | 'delivery' | null>(null);
  const [scopeMode, setScopeMode] = useState<CanvasScopeMode>('auto');
  const [connectionKind, setConnectionKind] = useState<CreationConnectionKind>('reference');
  /**
   * How the next connector LOOKS — a separate axis from what it MEANS (`connectionKind` is semantics the board computes over).
   * Changing it restyles the connections BETWEEN the selected objects as well as arming the next draw. See `lib/canvasConnectionStyle.ts`.
   */
  const [connectionStyle, setConnectionStyleState] = useState<ConnectionStyle>(DEFAULT_CONNECTION_STYLE);
  const [title, setTitle] = useState<string>(UNNAMED_SESSION);
  /** The board opened with a camera of its own (`pendingViewportRef` holds it). STATE: a World already on show takes it up on it. */
  const [cameraStored, setCameraStored] = useState(false);
  const surfaceState = useCanvasSurfaceState({ initialModelComparisonIds, initialSurface, sessionId, nodes });
  const menus = useCanvasChromeMenus(initialShareOpen);
  /**
   * The two phone decisions CSS cannot make: which host renders the board menu and the invite sheet (rendering, not hiding — see
   * `usePhoneViewport`), and which verb the composer arms while the Brain sheet is open. A third gate sits on top of the media query:
   * an embedding host (`hostSurfaces`) is a docked editor panel, routinely narrower than 767px, and must keep the desktop chrome.
   */
  const phoneViewport = usePhoneViewport() && !hostSurfaces;
  const [templateOpen, setTemplateOpen] = useState(false);
  const templateBrowser = useCanvasTemplateBrowser(templateOpen);
  /** Whether this board builds something the App surface could actually open — asked of the app, not of `nodes.length`. */
  const runnableApp = useMemo(() => sessionHasApp(nodes), [nodes]);
  const nodePanels = useCanvasNodePanels({ boardRef: flowWrapRef, selectedId, setInspectorFocus });
  const liveControls = useCanvasLiveSessionControls(initialPresent);
  // "Is there a room here, may I open it, and is one already running" — one decision, owned by the hook; the canvas never assembles a room itself.
  const liveRoom = useCanvasLiveRoom();
  /** The pen currently in hand — `null` means the pointer pans and selects. Colour, width and the last tool persist. */
  const [drawing, setDrawing] = useState<DrawingPreferences | null>(null);
  // Pan is the default in both pointer worlds; the toggle exists because a one-finger drag can only do one of the two things.
  const [canvasGesture, setCanvasGesture] = useState<'pan' | 'select'>('pan');
  /** Connect in hand: the next picks on the ground are its two ends (`useConnectTool`). */
  const [connecting, setConnecting] = useState<ConnectingState | null>(null);
  const [street, setStreet] = useState<OpenStreet | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [branchParentId, setBranchParentId] = useState<string | null>(null);
  const [mergeReview, setMergeReview] = useState<MergeReview | null>(null);
  const focusState = useCanvasFocusState();
  const [creatingBuild, setCreatingBuild] = useState(false);
  const [framePresets, setFramePresets] = useState<FramePreset[]>([]);
  const [serverTemplates, setServerTemplates] = useState<ServerCreationTemplate[]>([]);
  const inviteDraft = useInviteDraft();
  const [prompt, setPrompt] = useState('');
  const [twilioPromptSelected, setTwilioPromptSelected] = useState(false);
  /**
   * THE run — this session's Brain turn lives in the shared run store (`startRun` under `canvasRunKey`), the same store every chat
   * surface runs in: whether a turn is in flight and its live trace are READ from it, never mirrored here. A turn on the shared
   * `startRun` never narrates `turn`: it is in flight while its run is live or its request is still pending.
   */
  const canvasRun = useRunSnapshot(canvasRunKey(sessionId));
  const thinking = canvasRun.turn != null || canvasRun.running || canvasRun.pendingTurn != null;
  const brainRunStartedAt = useBrainRunStartedAt(thinking, canvasRun.activity?.startedAt ?? null);
  const [activeAgentIds, setActiveAgentIds] = useState<Set<string>>(() => new Set());
  const [modelSelection, setModelSelection] = useState<ChatModelSelection>(() => persistence === 'local' ? guestSettings().modelSelection : { mode: 'auto' });
  const { options: canvasModelOptions, identity: modelIdentity } = useChatModelOptions();
  // One group per concern, each field named once; a hook's own result IS its group where it holds exactly that concern.
  return {
    ...useBoardRefs(flowWrapRef),
    surface: surfaceState,
    menus,
    templates: { templateOpen, setTemplateOpen, templateBrowser, serverTemplates, setServerTemplates, framePresets, setFramePresets, inviteDraft },
    panels: { ...nodePanels, inspectorFocus, setInspectorFocus },
    focus: focusState,
    live: { ...liveControls, liveRoom },
    drawing: { drawing, setDrawing, drawingMode: drawing !== null, canvasGesture, setCanvasGesture, connecting, setConnecting, street, setStreet, connectionKind, setConnectionKind, connectionStyle, setConnectionStyleState },
    view: { cameraStored, setCameraStored, showHidden, setShowHidden, phoneViewport, runnableApp, title, setTitle, scopeMode, setScopeMode, evermindLiveByNodeId, setEvermindLiveByNodeId },
    branching: { branchParentId, setBranchParentId, mergeReview, setMergeReview, creatingBuild, setCreatingBuild },
    i18n: { fmt, locale, ...translators, errorText, router, toast },
    turn: { ...turnGate, canvasComposerId, canvasRun, thinking, brainRunStartedAt, brainTrace: canvasRun.trace, activeAgentIds, setActiveAgentIds },
    model: { modelSelection, setModelSelection, canvasModelOptions, modelIdentity },
    prompt: { prompt, setPrompt, twilioPromptSelected, setTwilioPromptSelected },
  };
}

/** A stable "no comparison" — the surface state memoises the ids on identity. */
const NO_MODEL_COMPARISON: readonly string[] = [];

/**
 * The board itself: the objects and connections and their writers, what is selected of them (`useBoardSelection`), the pill, and the World's camera with the element it is measured through and the placement helpers built on both.
 */
function useBoardGraph(sessionId: string, persistence: 'local' | 'server') {
  const { canvasText } = useCanvasTranslators();
  const [nodes, setNodes, onNodesChange, setNodesOnScreen] = useSessionNodesState<CreationFlowNode>(sessionId, persistence, persistence === 'local' ? initialNodes(canvasText) : []);
  const [edges, setEdges, onEdgesChange, setEdgesOnScreen] = useSessionEdgesState<Edge>(sessionId, persistence, persistence === 'local' ? initialEdges(canvasText) : []);
  const selection = useBoardSelection(nodes);
  const { notice, setNotice, noteSaveState } = useCanvasNotice();
  /** The World's camera over the ground, in board terms, while the World is on show (`useWorldCamera`). */
  const worldCameraRef = useRef<BoardCamera | null>(null);
  const flowWrapRef = useRef<HTMLDivElement | null>(null);
  /**
   * How much board a layout has to spend, measured now — ONE reader for every placement decision (authoring, arranging,
   * pasting), reachable through a ref from things built once. `placeAppendedRef` places a batch against everything on the
   * board INCLUDING the rest of the batch; it is a ref because 27 append sites read it and it closes over refs only. The zoom is
   * divided out: seen from twice as far, the same screen has room for twice the board.
   */
  const layoutViewport = useCallback(() => {
    const across = flowWrapRef.current?.getBoundingClientRect().width;
    return canvasLayoutViewport({
      boardWidth: across ? across / (worldCameraRef.current?.viewport()?.zoom || 1) : undefined,
      screenWidth: typeof window === 'undefined' ? undefined : window.innerWidth,
    });
  }, []);
  const layoutViewportRef = useLatestRef(layoutViewport);
  const placeAppendedRef = useLatestRef<(current: readonly CreationFlowNode[], additions: readonly CreationFlowNode[]) => CreationFlowNode[]>(
    (current, additions) => placeAppendedCanvasNodes(current, additions, layoutViewport()),
  );
  return {
    graph: { nodes, setNodes, onNodesChange, setNodesOnScreen, edges, setEdges, onEdgesChange, setEdgesOnScreen },
    selection,
    noticeText: { notice }, noticeWriters: { setNotice, noteSaveState }, flow: { worldCameraRef, flowWrapRef, layoutViewportRef, placeAppendedRef },
  };
}

/** Owns the board's state and publishes it; everything under it reads the slice hooks of `canvasBoardSlices`. */
export function CanvasBoardProvider({ sessionId, persistence, initialShareOpen = false, initialPresent = false, initialModelComparisonIds = NO_MODEL_COMPARISON, hostSurfaces, initialSurface, children }: Partial<BoardEntry> & Pick<BoardEntry, 'sessionId' | 'persistence'> & { children: ReactNode }) {
  const graph = useBoardGraph(sessionId, persistence);
  // Re-built when the provider renders — i.e. when the state it owns changes; each group is kept the same object until one of ITS fields does.
  const state = useBoardState({ sessionId, persistence, initialShareOpen, initialPresent, initialModelComparisonIds, hostSurfaces, initialSurface, nodes: graph.graph.nodes, selectedId: graph.selection.selectedId, flowWrapRef: graph.flow.flowWrapRef });
  return <CanvasBoardValueProvider value={{ ...graph, ...state }}>{children}</CanvasBoardValueProvider>;
}
