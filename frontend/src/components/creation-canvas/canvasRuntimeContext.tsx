import { useCallback, useEffect, useMemo, type ReactNode } from 'react';
import { canvasSurface } from '@/lib/canvasHost';
import { CANVAS_LANDING_SURFACE, canvasSurfaceDefinition } from '@/lib/canvasSurfaces';
import { canvasLensDefinition } from '@/lib/canvasLens';
import { useSectionTour } from '@/components/onboarding/useSectionTour';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { usePublishBoardToShell } from '@/lib/canvas/usePublishBoardToShell';
import { useGuestComposer } from '@/lib/brain/hooks/useGuestComposer';
import { useBrainAccountPreferences } from '@/lib/brain/hooks/useBrainAccountPreferences';
import { createGroupContext } from './canvasSliceContext';
import { CanvasRuntimeStateProvider, useCanvasRuntimeState } from './canvasRuntimeState';
import { CREATION_CANVAS_TOUR } from './canvasSeed';
import { useCanvasFlowRefs, useCanvasGraph, useCanvasI18nSlice, useCanvasMenusSlice, useCanvasModelSlice, useCanvasNoticeWriters, useCanvasPanelsSlice } from './canvasBoardSlices';
import { useCanvasPromptSlice, useCanvasSurfaceSlice, useCanvasTurnSlice } from './canvasBoardSlices';
import { useCanvasSessionFacts } from './chrome/canvasSessionContext';
import { useSessionTimelineSlice } from './chrome/canvasSessionSlices';
import { useCanvasEvermindProject } from './hooks/useCanvasEvermindProject';
import { useCanvasBrainConversation } from './hooks/useCanvasBrainConversation';
import { useCanvasDockAndFullscreen } from './hooks/useCanvasDockAndFullscreen';
import { useCanvasSessionModes } from './hooks/useCanvasSessionModes';
import { useCanvasMemorySwitch } from './hooks/useCanvasMemorySwitch';
import { useCanvasSession } from './hooks/useCanvasSession';
import { useAwaitingServer } from './hooks/useAwaitingServer';
import { useLockedChangeNotice } from './hooks/useLockedChangeNotice';
import { useCanvasSessionSync } from './hooks/useCanvasSessionSync';
import { useCanvasPresence } from './hooks/useCanvasPresence';
import { useHeldByOthers } from './hooks/useHeldByOthers';
import { useCanvasScope } from './hooks/useCanvasScope';
import { useCanvasLivePublish } from './hooks/useCanvasLivePublish';
import { useCanvasBoardModel } from './hooks/useCanvasBoardModel';
import { useCanvasLens } from './hooks/useCanvasLens';
import { useCanvasEntryApp } from './hooks/useCanvasEntryApp';
import { useCanvasTourDefaults } from './hooks/useCanvasTourDefaults';
import { useAppManifestText } from './hooks/useAppManifestText';
import { useCanvasSessionApp, useOpenCanvasApp } from './hooks/useCanvasSessionApp';
import { useCanvasHost } from './canvasHostContext';
import { useCanvasComposer } from './hooks/useCanvasComposer';

/**
 * WHAT THE CANVAS DERIVES from the board and the session — the shared room and who is on the relay (the runtime's own state, owned by
 * `CanvasRuntimeStateProvider`), the loaded session, the lens, the scope, the session's app, the Brain conversation and the composer's
 * state. Built once and READ by the actions and the regions, so none of it is carried down as a prop. It owns the effects that keep the
 * board in step with the server and the relay (session sync, live publish, the shell's view of the board).
 */
function useBuildCanvasRuntime() {
  const { nodes, setNodes } = useCanvasGraph();
  const { setNotice } = useCanvasNoticeWriters();
  const { placeAppendedRef } = useCanvasFlowRefs();
  const { t } = useCanvasI18nSlice();
  const { surfaceTarget, surface, exitSurface, setSurface } = useCanvasSurfaceSlice();
  const { setMoreOpen, setShareOpen } = useCanvasMenusSlice();
  const { openObjectPicker } = useCanvasPanelsSlice();
  const { prompt, setPrompt } = useCanvasPromptSlice();
  const { thinking } = useCanvasTurnSlice();
  const { modelSelection } = useCanvasModelSlice();
  const { sessionId, persistence, lens, canEdit } = useCanvasSessionFacts();
  const { initialStarter } = useCanvasHost();
  const { timeline } = useSessionTimelineSlice();
  const room = useCanvasRuntimeState();
  const { currentUserId } = room;

  const localizedTourDefaults = useCanvasTourDefaults(t);
  const sectionTour = useSectionTour({
    ...CREATION_CANVAS_TOUR,
    stepCompletedEvent: 'creation_tutorial_step_completed',
    audienceId: currentUserId || (persistence === 'local' ? 'guest' : null),
    activity: { sessionId, clientSurface: canvasSurface() },
    enabled: canvasLensDefinition(lens).tours, // no tour of chrome the lens does not draw
    onScreen: useBoardOnScreen(), // nor over a page that the board waits behind
  });
  const prepareTourStep = useCallback((step: number) => {
    setMoreOpen(false);
    setShareOpen(false);
    // The palette step points at the Add of the bar over the World's ground, so the ground comes first.
    if (step === 1) {
      setSurface(CANVAS_LANDING_SURFACE);
      openObjectPicker();
    }
  }, [openObjectPicker, setMoreOpen, setShareOpen, setSurface]);
  const { updateBrainDock, toggleFullscreen } = useCanvasDockAndFullscreen();
  const { memoryEnabled, memoryLoading, setMemoryMode } = useCanvasMemorySwitch({ nodes, sessionId, persistence });
  // PRD 51 D2: Balanced, thinking off, persisted per user — the SAME account preferences the web Brain chat reads.
  const account = useBrainAccountPreferences();
  const guest = useGuestComposer();
  const runShapingControls = persistence === 'local' ? {
    ...account,
    effort: guest.effort, setEffort: guest.onEffortChange,
    thinking: guest.thinking, setThinking: guest.onThinkingChange,
    webBrowsing: guest.webBrowsing, setWebBrowsing: guest.onWebBrowsingChange,
    runShaping: { effort: guest.effort, thinking: guest.thinking, webBrowsing: guest.webBrowsing },
    showExecutionSteps: guest.executionSteps, setShowExecutionSteps: guest.onExecutionStepsChange,
  } : account;
  const { currentSnapshot, refreshFromServer, ensureBoardSession, serverHold, serverReady, boardLoaded, boardSettled, serverRoleResolved } = useCanvasSession();
  const awaitingServer = useAwaitingServer(serverHold);
  useLockedChangeNotice();
  const { setAutoApplyMode, setSessionMode } = useCanvasSessionModes(awaitingServer === null);
  // HOW THIS BOARD IS PRESENTED (`lib/canvasLens.ts`) — every lens decision reads this def, never the id.
  const lensState = useCanvasLens({ boardLoaded, updateBrainDock });
  const lensDef = lensState.def;
  const showApp = useCallback(() => setSurface('app'), [setSurface]);
  const openApp = useOpenCanvasApp({ setNodes, showApp });
  useCanvasSessionSync({ ensureBoardSession, refreshFromServer, serverReady, openApp });
  const { liveMembers, presenceSelfId } = useCanvasPresence();
  // Its OWN narrow group: the board's cursors read only these two, so a presence tick or a relay-state change does not re-render the flow.
  const presence = useMemo(() => ({ liveMembers, presenceSelfId }), [liveMembers, presenceSelfId]);
  const heldByOthers = useHeldByOthers(liveMembers, presenceSelfId);

  /**
   * The object the active surface is about, or null. Derived rather than stored alongside the id, so a target that is deleted — by
   * this user, a collaborator or Brain — simply stops resolving, and the effect below returns to the board: a surface with no
   * object renders nothing and offers nothing.
   */
  const surfaceNode = surfaceTarget ? nodes.find((node) => node.id === surfaceTarget) ?? null : null;
  useEffect(() => {
    if (canvasSurfaceDefinition(surface).scope === 'object' && !surfaceNode) exitSurface();
  }, [surface, surfaceNode, exitSurface]);
  const { scopedNodes, scopedNodeIds, effectiveSelectedIds, resolvedScopeMode, scopeLabel } = useCanvasScope();
  useCanvasLivePublish();
  // What this board tells the shell; the gate it returns is what a turn started WITHOUT the composer (a per-object action) must also obey.
  const assistantGate = usePublishBoardToShell(sessionId, nodes, thinking);
  const evermindProjectId = useCanvasEvermindProject(nodes, scopedNodes, scopedNodeIds);
  // PRD 51: the Canvas's Brain conversation (the shared hook over the session timeline) and the web chat's own failover wiring.
  const { conversation: canvasConversation, modelSurface: canvasModelSurface, failoverPolicy, failoverControl, pickFallbackModel, windowSources } = useCanvasBrainConversation({ sessionId, timeline, modelSelection, failover: runShapingControls.failover, setFailover: runShapingControls.setFailover, notify: setNotice, evermindProjectId });
  const { nodesRef, framedBoardRef, stage, appendTimeline, edgesRef, updateNodeData, moveDealFromNode, updateWebsiteViewport, lockBlocked, cardsEditable } = useCanvasBoardModel();
  const sessionApp = useCanvasSessionApp({ nodes, nodesRef, setNodes, stage, placeAppendedRef, persistence });
  // The session app's workspace manifest: the room stands the agents it declares (a starter kit's app has no code cards).
  const sessionAppStore = sessionApp.app?.store ?? null;
  const sessionAppManifest = useAppManifestText(sessionAppStore);
  const sessionAppCard = sessionApp.app?.nodeId;
  const roomSessionApp = useMemo(() => (sessionAppStore ? { id: String(sessionAppStore.id), siteId: sessionAppCard, manifest: sessionAppManifest } : null), [sessionAppStore, sessionAppCard, sessionAppManifest]);
  const canvasComposer = useCanvasComposer({ app: sessionApp.app, createApp: sessionApp.createApp, selectApp: sessionApp.selectApp, showApp, canEdit, prompt, setPrompt, appendTimeline, messages: canvasConversation.messages });
  // The app the lens expects, made once the loaded board is on screen — before the first turn.
  const entryApp = useCanvasEntryApp({ boardLoaded, nodes, modality: initialStarter ?? lensDef.appModality, canEdit, createApp: sessionApp.createApp });

  return {
    room: { ...room, awaitingServer },
    presence,
    sync: { currentSnapshot, boardLoaded, boardSettled, serverRoleResolved, nodesRef, framedBoardRef, edgesRef, stage, appendTimeline, updateNodeData, moveDealFromNode, updateWebsiteViewport, lockBlocked, heldByOthers, cardsEditable, surfaceNode, assistantGate },
    lensScope: { lensState, lensDef, scopedNodes, scopedNodeIds, effectiveSelectedIds, resolvedScopeMode, scopeLabel, showApp, openApp, sessionApp, roomSessionApp, entryApp, evermindProjectId },
    composer: {
      canvasComposer, canvasConversation, canvasModelSurface, failoverPolicy, failoverControl, pickFallbackModel, windowSources, runShapingControls, memoryEnabled, memoryLoading,
      setMemoryMode, setAutoApplyMode, setSessionMode, updateBrainDock, toggleFullscreen,
    },
    tour: { localizedTourDefaults, sectionTour, prepareTourStep },
  };
}

/** What the canvas derives from the board and the session — see `useBuildCanvasRuntime`. */
export type CanvasRuntime = ReturnType<typeof useBuildCanvasRuntime>;

/*
 * THE RUNTIME, GROUPED BY CONCERN: the room and who is in it, the sync with the server and the relay, the lens and the scope, the
 * composer's state, the tour. A region reads the group it uses (`useCanvasRoom()`, `useCanvasSync()`, …) and is re-rendered only when
 * that group changes.
 */
const runtime = createGroupContext<CanvasRuntime>()('useCanvasRuntime', 'CanvasRuntimeProvider', ['room', 'presence', 'sync', 'lensScope', 'composer', 'tour']);

/** The raw provider, for a test that already holds the value. */
export const CanvasRuntimeValueProvider = runtime.Provider;

/** The room, the people in it, the relay, and why the server cannot be asked about the session, when it cannot (`awaitingServer`). */
export const useCanvasRoom = () => runtime.useGroup('room');
/** Who is live on the board: `liveMembers` and `presenceSelfId` only. */
export const useCanvasPresenceGroup = () => runtime.useGroup('presence');
/** The sync with the server and the relay, and the board model's writers. */
export const useCanvasSync = () => runtime.useGroup('sync');
/** The lens, the scope, the session's app. */
export const useCanvasLensScope = () => runtime.useGroup('lensScope');
/** The Brain conversation and the composer's state (memory, mode, failover, the dock). */
export const useCanvasComposerRuntime = () => runtime.useGroup('composer');
/** The onboarding tour. */
export const useCanvasTourRuntime = () => runtime.useGroup('tour');

function CanvasRuntimeBuilder({ children }: { children: ReactNode }) {
  return <runtime.Provider value={useBuildCanvasRuntime()}>{children}</runtime.Provider>;
}

/** Owns the runtime's state, derives the runtime once (it sits under the board, history, session and host providers) and publishes it to the actions and the regions. */
export function CanvasRuntimeProvider({ children }: { children: ReactNode }) {
  return <CanvasRuntimeStateProvider><CanvasRuntimeBuilder>{children}</CanvasRuntimeBuilder></CanvasRuntimeStateProvider>;
}
