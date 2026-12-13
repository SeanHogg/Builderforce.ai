import { createContext, useCallback, useContext, useMemo, useRef, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from 'react';
import type { Edge, ReactFlowInstance } from '@xyflow/react';
import { useLocale } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRunSnapshot } from '@seanhogg/builderforce-brain-embedded';
import type { CreationConnectionKind } from '@builderforce/creation-canvas-contract';
import { useCanvasLayoutViewport } from '@/components/canvas/useCanvasLayoutViewport';
import type { ChatModelSelection } from '@/components/ChatInput';
import { useToast } from '@/components/ToastProvider';
import { useFormat } from '@/i18n/useFormat';
import { useErrorText } from '@/i18n/useErrorMessage';
import { useCanvasLiveRoom } from '@/lib/live/useCanvasLiveRoom';
import { type ConnectionStyle, DEFAULT_CONNECTION_STYLE } from '@/lib/canvasConnectionStyle';
import { sessionHasApp } from '@/lib/canvasSessionApp';
import type { CanvasSurfaceId } from '@/lib/canvasSurfaces';
import { useChatModelOptions } from '@/lib/useLlmModels';
import { usePhoneViewport } from '@/lib/usePhoneViewport';
import type { CreationTemplate as ServerCreationTemplate } from '@/lib/builderforceApi';
import type { CreationFlowNode } from './CreationNode';
import type { CanvasSurfaceNodes } from './CanvasSurfaceRouter';
import { canvasRunKey } from './brainTurn/canvasRunKey';
import type { FramePreset, MergeReview } from './canvasBoardTypes';
import { initialEdges, initialNodes } from './canvasSeed';
import type { CanvasGesture } from './canvasPointerMode';
import { placeAppendedCanvasNodes } from './creationCanvasLayout';
import type { DrawingPreferences } from './drawingPreferences';
import { useSessionEdgesState, useSessionNodesState } from './sessionBoardWriters';
import type { CreationNodeData } from './types';
import type { CanvasScopeMode } from './chrome/CanvasScopeChip';
import { useInviteDraft } from './chrome/CanvasInviteSheet';
import { useCanvasTemplateBrowser } from './chrome/CanvasTemplateMenu';
import { useCanvasChromeMenus } from './chrome/useCanvasChromeMenus';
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
import { useLatestRef } from './hooks/useLatestRef';

type NodesState = ReturnType<typeof useSessionNodesState<CreationFlowNode>>;
type EdgesState = ReturnType<typeof useSessionEdgesState<Edge>>;

/**
 * THE BOARD — what every action that touches the board reads: the objects and connections, what is selected, how a new
 * object is placed against the rest, and the pill that reports what happened. ONE concern; the leaf hooks read it
 * themselves instead of being handed fifteen of its fields each.
 *
 * Deliberately not here: the session (`canvasSessionContext`), the Brain run, the panels. Those change for other reasons.
 */
export interface CanvasBoardValue {
  nodes: NodesState[0]; setNodes: NodesState[1]; onNodesChange: NodesState[2]; setNodesOnScreen: NodesState[3];
  edges: EdgesState[0]; setEdges: EdgesState[1]; onEdgesChange: EdgesState[2]; setEdgesOnScreen: EdgesState[3];
  selectedId: string | null; setSelectedId: Dispatch<SetStateAction<string | null>>;
  selectedIds: string[]; setSelectedIds: Dispatch<SetStateAction<string[]>>;
  /** The object `selectedId` names, or null — derived, never stored beside the id. */
  selectedNode: CreationFlowNode | null;
  notice: string; setNotice: (text: string) => void; noteSaveState: () => void;
  /** The React Flow instance once the board is mounted, the element it is measured through, and the placement helpers built on both. */
  flowRef: RefObject<ReactFlowInstance<CreationFlowNode, Edge> | null>;
  flowWrapRef: RefObject<HTMLDivElement | null>;
  layoutViewportRef: RefObject<ReturnType<typeof useCanvasLayoutViewport>>;
  placeAppendedRef: RefObject<(current: readonly CreationFlowNode[], additions: readonly CreationFlowNode[]) => CreationFlowNode[]>;
}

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
   * surface switcher and React Flow and so is defined late; `seatTeammate` needs it and is defined early. A ref rather than
   * reordering two thousand lines of callbacks, and rather than a second hand-rolled select-and-fit that would drift from the real one.
   */
  const revealObjectRef = useRef<(objectId: string) => void>(() => undefined);
  const { composerDockRef, topChromeSpaceRef } = useCanvasChromeBands({ boardRef: flowWrapRef, shellRef });
  const { inFlightRequestRef, inFlightUseCaseIdRef, turnScopeRef, turnToolCallsRef } = useCanvasTurnRefs();
  return {
    shellRef, hydratedRef, revisionRef, revision, commitRevision, revealObjectRef, composerDockRef, topChromeSpaceRef,
    inFlightRequestRef, inFlightUseCaseIdRef, turnScopeRef, turnToolCallsRef,
    lastSavedGraphRef: useRef(''), sessionOpenCorrelationRef: useRef(crypto.randomUUID()), currentGraphRef: useRef(''), saveInFlightRef: useRef(false),
    activePresenceInitializedRef: useRef(false), activeMemberIdsRef: useRef<Set<string>>(new Set()), viewportRef: useRef({ x: 0, y: 0, zoom: 1 }),
    cursorRef: useRef<{ x: number; y: number } | null>(null),
    /** The live socket, when it is open — the channel pointer frames go out on. */
    liveSocketRef: useRef<WebSocket | null>(null),
    pendingViewportRef: useRef<{ x: number; y: number; zoom: number } | null>(null),
    drawingPointsRef: useRef<Array<{ x: number; y: number }>>([]), initialPromptSubmittedRef: useRef(false), modelComparisonStartedRef: useRef(false),
    autoApplyRef: useRef(true), mobileViewportFittedRef: useRef(false),
  };
}

/**
 * The canvas's own state: what is open, the pen in hand, the prompt and the Brain turn in flight — declared once, owned by the
 * provider, read by whichever hook or region acts on it. The board itself (objects, connections, selection) is `CanvasBoardValue`.
 */
function useBoardState({ sessionId, initialShareOpen, initialPresent, initialModelComparisonIds, hostSurfaces, initialSurface, nodes, selectedId, flowWrapRef }: BoardEntry & {
  nodes: CreationFlowNode[]; selectedId: string | null; flowWrapRef: RefObject<HTMLDivElement | null>;
}) {
  const fmt = useFormat();
  /** The board's language — recorded on content minted INTO the board (the worked course's `language`), alongside the copy `canvasText` mints in it. */
  const locale = useLocale();
  const { t, canvasText, canvasTextRef, canvasNotices, templateText, tMiro, tSocial, tStep, tPoll, importLabel } = useCanvasTranslators();
  const errorText = useErrorText();
  const router = useRouter();
  const { guestLimit, setGuestLimit, describeTurnError, modelRefusal, setModelRefusal, modeGate, composerId: canvasComposerId } = useCanvasTurnGate({ sessionId, t });
  const toast = useToast();
  const [evermindLiveByNodeId, setEvermindLiveByNodeId] = useState<Record<string, Partial<CreationNodeData>>>({});
  /** Which inspector section a wide panel was opened AT — set together with, and read together with, the panel state. */
  const [inspectorFocus, setInspectorFocus] = useState<'knowledge' | 'test' | 'evaluation' | 'delivery' | null>(null);
  const [scopeMode, setScopeMode] = useState<CanvasScopeMode>('auto');
  const [connectionKind, setConnectionKind] = useState<CreationConnectionKind>('reference');
  /**
   * How the next connector LOOKS — a separate axis from what it MEANS (`connectionKind` is semantics the board computes over).
   * Changing it restyles whatever edges are SELECTED as well as arming the next draw. See `lib/canvasConnectionStyle.ts`.
   */
  const [connectionStyle, setConnectionStyleState] = useState<ConnectionStyle>(DEFAULT_CONNECTION_STYLE);
  const [title, setTitle] = useState('Untitled session');
  const [minimapOpen, setMinimapOpen] = useState(true);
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
  const [canvasGesture, setCanvasGesture] = useState<CanvasGesture>('pan');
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
  const [modelSelection, setModelSelection] = useState<ChatModelSelection>({ mode: 'auto' });
  const { options: canvasModelOptions, identity: modelIdentity } = useChatModelOptions();
  return {
    ...useBoardRefs(flowWrapRef), ...surfaceState, ...menus, ...nodePanels, ...liveControls, ...focusState,
    fmt, locale, t, canvasText, canvasTextRef, canvasNotices, templateText, tMiro, tSocial, tStep, tPoll, importLabel, errorText, router, guestLimit, setGuestLimit,
    describeTurnError, modelRefusal, setModelRefusal, modeGate, canvasComposerId, toast, evermindLiveByNodeId, setEvermindLiveByNodeId, inspectorFocus, setInspectorFocus,
    scopeMode, setScopeMode, connectionKind, setConnectionKind, connectionStyle, setConnectionStyleState, title, setTitle, minimapOpen, setMinimapOpen,
    phoneViewport, templateOpen, setTemplateOpen, templateBrowser, runnableApp, liveRoom, drawing, setDrawing, drawingMode: drawing !== null, canvasGesture, setCanvasGesture,
    showHidden, setShowHidden, branchParentId, setBranchParentId, mergeReview, setMergeReview, creatingBuild, setCreatingBuild, framePresets, setFramePresets,
    serverTemplates, setServerTemplates, inviteDraft, prompt, setPrompt, twilioPromptSelected, setTwilioPromptSelected, canvasRun, thinking, brainRunStartedAt,
    brainTrace: canvasRun.trace, activeAgentIds, setActiveAgentIds, modelSelection, setModelSelection, canvasModelOptions, modelIdentity,
  };
}

/** Everything the canvas's own state holds — read through `useCanvasBoardState()`. */
export type CanvasBoardState = ReturnType<typeof useBoardState>;

const CanvasBoardContext = createContext<CanvasBoardValue | null>(null);
const CanvasBoardStateContext = createContext<CanvasBoardState | null>(null);

/** The raw providers, for a host or a test that already holds the value. */
export const CanvasBoardValueProvider = CanvasBoardContext.Provider;
export const CanvasBoardStateValueProvider = CanvasBoardStateContext.Provider;

/** A stable "no comparison" — the surface state memoises the ids on identity. */
const NO_MODEL_COMPARISON: readonly string[] = [];

/** Owns the board's state and publishes it; everything under it reads `useCanvasBoard()` / `useCanvasBoardState()`. */
export function CanvasBoardProvider({ sessionId, persistence, initialShareOpen = false, initialPresent = false, initialModelComparisonIds = NO_MODEL_COMPARISON, hostSurfaces, initialSurface, children }: Partial<BoardEntry> & Pick<BoardEntry, 'sessionId' | 'persistence'> & { children: ReactNode }) {
  const { canvasText } = useCanvasTranslators();
  const [nodes, setNodes, onNodesChange, setNodesOnScreen] = useSessionNodesState<CreationFlowNode>(sessionId, persistence, persistence === 'local' ? initialNodes(canvasText) : []);
  const [edges, setEdges, onEdgesChange, setEdgesOnScreen] = useSessionEdgesState<Edge>(sessionId, persistence, persistence === 'local' ? initialEdges(canvasText) : []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const { notice, setNotice, noteSaveState } = useCanvasNotice();
  const flowRef = useRef<ReactFlowInstance<CreationFlowNode, Edge> | null>(null);
  const flowWrapRef = useRef<HTMLDivElement | null>(null);
  /**
   * How much board a layout has to spend, measured now — ONE reader for every placement decision (authoring, arranging,
   * pasting), reachable through a ref from things built once. `placeAppendedRef` places a batch against everything on the
   * board INCLUDING the rest of the batch; it is a ref because 27 append sites read it and it closes over refs only.
   */
  const layoutViewport = useCanvasLayoutViewport({ boardRef: flowWrapRef, instanceRef: flowRef });
  const layoutViewportRef = useLatestRef(layoutViewport);
  const placeAppendedRef = useLatestRef<(current: readonly CreationFlowNode[], additions: readonly CreationFlowNode[]) => CreationFlowNode[]>(
    (current, additions) => placeAppendedCanvasNodes(current, additions, layoutViewport()),
  );
  const selectedNode = useMemo(() => nodes.find((node) => node.id === selectedId) ?? null, [nodes, selectedId]);
  const value = useMemo<CanvasBoardValue>(() => ({
    nodes, setNodes, onNodesChange, setNodesOnScreen, edges, setEdges, onEdgesChange, setEdgesOnScreen, selectedId, setSelectedId, selectedIds, setSelectedIds, selectedNode,
    notice, setNotice, noteSaveState, flowRef, flowWrapRef, layoutViewportRef, placeAppendedRef,
  }), [nodes, setNodes, onNodesChange, setNodesOnScreen, edges, setEdges, onEdgesChange, setEdgesOnScreen, selectedId, selectedIds, selectedNode, notice, setNotice, noteSaveState, layoutViewportRef, placeAppendedRef]);
  // Re-built when the provider renders — i.e. when the state it owns changes — which is exactly when its readers must.
  const state = useBoardState({ sessionId, persistence, initialShareOpen, initialPresent, initialModelComparisonIds, hostSurfaces, initialSurface, nodes, selectedId, flowWrapRef });
  return <CanvasBoardContext.Provider value={value}><CanvasBoardStateContext.Provider value={state}>{children}</CanvasBoardStateContext.Provider></CanvasBoardContext.Provider>;
}

export function useCanvasBoard(): CanvasBoardValue {
  const value = useContext(CanvasBoardContext);
  if (!value) throw new Error('useCanvasBoard must be read inside CanvasBoardProvider');
  return value;
}

export function useCanvasBoardState(): CanvasBoardState {
  const value = useContext(CanvasBoardStateContext);
  if (!value) throw new Error('useCanvasBoardState must be read inside CanvasBoardProvider');
  return value;
}
