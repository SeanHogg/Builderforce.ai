import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLivePresence } from '@/lib/canvas/useLivePresence';
import { canvasSurface } from '@/lib/canvasHost';
import { canvasSurfaceDefinition } from '@/lib/canvasSurfaces';
import { canvasLensDefinition } from '@/lib/canvasLens';
import { useSectionTour } from '@/components/onboarding/useSectionTour';
import { useSharedCanvasRoom } from '@/domains/canvas/presentation/useSharedCanvasRoom';
import { usePublishBoardToShell } from '@/lib/canvas/usePublishBoardToShell';
import { useBrainAccountPreferences } from '@/lib/brain/hooks/useBrainAccountPreferences';
import type { CreationSessionDetail, CreationSessionInvitation } from '@/lib/builderforceApi';
import type { CanvasPresenceState } from '@builderforce/creation-canvas-contract';
import { CREATION_CANVAS_TOUR } from '../canvasSeed';
import { useCanvasBoard, useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { useCanvasSessionControls, useCanvasSessionFacts, useCanvasSessionState } from '../chrome/canvasSessionContext';
import { useCanvasEvermindProject } from './useCanvasEvermindProject';
import { useCanvasPresenceRelay } from './useCanvasPresenceRelay';
import { useCanvasBrainConversation } from './useCanvasBrainConversation';
import { useCanvasDockAndFullscreen } from './useCanvasDockAndFullscreen';
import { useCanvasSessionModes } from './useCanvasSessionModes';
import { useCanvasMemorySwitch } from './useCanvasMemorySwitch';
import { useCanvasSession } from './useCanvasSession';
import { useCanvasSessionSync } from './useCanvasSessionSync';
import { useCanvasPresence } from './useCanvasPresence';
import { useCanvasScope } from './useCanvasScope';
import { useCanvasLivePublish } from './useCanvasLivePublish';
import { useCanvasBoardModel } from './useCanvasBoardModel';
import { useLatestRef } from './useLatestRef';
import { useCanvasLens } from './useCanvasLens';
import { useCanvasEntryApp } from './useCanvasEntryApp';
import { useCanvasTourDefaults } from './useCanvasTourDefaults';
import { useCanvasSocialCampaignSync } from './useCanvasSocialCampaignSync';
import { useAppManifestText } from './useAppManifestText';
import { useCanvasSessionApp, useOpenCanvasApp } from './useCanvasSessionApp';
import { useCanvasComposer } from './useCanvasComposer';
import { useCanvasRealtimeState } from './useCanvasRealtimeState';
import { useCanvasObjectLock } from './useCanvasObjectLock';

/**
 * WHAT THE CANVAS DERIVES from the board and the session — the shared room and who is on the relay, the loaded session, the lens,
 * the scope, the session's app, the Brain conversation and the composer's state. Built once by `CanvasRuntimeProvider` and READ by
 * the actions and the regions, so none of it is carried down as a prop. It owns the effects that keep the board in step with
 * the server and the relay (session sync, live publish, the shell's view of the board).
 */
export function useBuildCanvasRuntime() {
  const { initialFocusId, initialSurface } = useCanvasHost();
  const { nodes, setNodes, setNodesOnScreen, edges, setEdgesOnScreen, selectedId, setSelectedId, selectedIds, setSelectedIds, selectedNode, setNotice, noteSaveState, flowRef, layoutViewportRef, placeAppendedRef } = useCanvasBoard();
  const {
    t, canvasText, canvasTextRef, tSocial, setEvermindLiveByNodeId, scopeMode, title, setTitle, comparisonModelIds, setSurfaceState, surfaceTarget, surface, exitSurface,
    setSurface, phase, setPhase, settleLoadedPhase, setMoreOpen, shareOpen, setShareOpen, templateOpen, phoneViewport, openObjectPicker, liveSession, followingUserId,
    setBranchParentId, setFramePresets, setServerTemplates, prompt, setPrompt, thinking, brainRunStartedAt, modelSelection, shellRef, hydratedRef, revisionRef, commitRevision,
    lastSavedGraphRef, sessionOpenCorrelationRef, currentGraphRef, activePresenceInitializedRef, activeMemberIdsRef, viewportRef, cursorRef, liveSocketRef, pendingViewportRef,
    autoApplyRef, mobileViewportFittedRef,
  } = useCanvasBoardState();
  const { sessionId, persistence, lens, role: sessionRole, canEdit } = useCanvasSessionFacts();
  const { setRole: setSessionRole } = useCanvasSessionControls();
  const {
    timeline, setTimeline, setTimelineOnScreen, fullscreen, setFullscreen, nativeFullscreenRef, setBrainDock, setAutoApply, setSessionMode_, persistedObjectIds,
    setPersistedObjectIds, setDatasetRowLimit, isComposingPrompt,
  } = useCanvasSessionState();
  const { journalRef } = useCanvasActionHistory();

  // WHERE everyone's pointer, typing, body and Brain run is RIGHT NOW (`useLivePresence`), as opposed to `members`, which is where they were at the last 8s poll.
  const liveRelay = useLivePresence();
  const { receive: receivePresence, clear: clearPresence } = liveRelay;
  const sharedRoom = useSharedCanvasRoom({
    enabled: persistence === 'local',
    sessionId,
    t: canvasText,
    notify: setNotice,
    adopt: (snapshot) => applyRoomSnapshotRef.current(snapshot),
    currentSnapshot: () => currentSnapshotRef.current(),
    onPresenceFrame: receivePresence,
  });
  const inRoom = sharedRoom.active;
  const persistSnapshot = sharedRoom.persist;
  /** A live presence channel exists: the server session's relay, or a shared guest room's. */
  const presenceLive = persistence === 'server' || inRoom;
  const sendRoomPresenceRef = useLatestRef(sharedRoom.sendPresence);
  const { loadingSession, setLoadingSession, realtimeState, setRealtimeState } = useCanvasRealtimeState(sessionId, persistence);
  const [members, setMembers] = useState<CreationSessionDetail['members']>([]);
  const livePresence = liveRelay.live;
  const [joinedCollaborator, setJoinedCollaborator] = useState<CreationSessionDetail['members'][number] | null>(null);
  const [allMembers, setAllMembers] = useState<CreationSessionDetail['members']>([]);
  const [pendingInvitations, setPendingInvitations] = useState<CreationSessionInvitation[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const localizedTourDefaults = useCanvasTourDefaults(t);
  const sectionTour = useSectionTour({
    ...CREATION_CANVAS_TOUR,
    stepCompletedEvent: 'creation_tutorial_step_completed',
    audienceId: currentUserId || (persistence === 'local' ? 'guest' : null),
    activity: { sessionId, clientSurface: canvasSurface() },
    enabled: canvasLensDefinition(lens).tours, // no tour of chrome the lens does not draw
  });
  const prepareTourStep = useCallback((step: number) => {
    setMoreOpen(false);
    setShareOpen(false);
    if (step === 1) openObjectPicker();
  }, [openObjectPicker, setMoreOpen, setShareOpen]);
  // This client's ephemeral state on the relay — see `useCanvasPresenceRelay`. It needs the shared room, so it is built here.
  const presenceRelay = useCanvasPresenceRelay(liveSocketRef, sendRoomPresenceRef);
  const sendPresence = useCallback((state: CanvasPresenceState) => presenceRelay.send(state), [presenceRelay]);
  const { updateBrainDock, toggleFullscreen } = useCanvasDockAndFullscreen({ autoApplyRef, comparisonModelIds, fullscreen, initialSurface, nativeFullscreenRef, phoneViewport, sessionId, setAutoApply, setBrainDock, setFullscreen, setSurfaceState, shellRef });
  const { setAutoApplyMode, setSessionMode } = useCanvasSessionModes({ autoApplyRef, persistence, sessionId, sessionRole, setAutoApply, setDatasetRowLimit, setFramePresets, setNotice, setPendingInvitations, setServerTemplates, setSessionMode_, shareOpen, t, templateOpen });
  const { memoryEnabled, memoryLoading, setMemoryMode } = useCanvasMemorySwitch({ nodes, sessionId, persistence });
  // PRD 51 D2: Balanced, thinking off, persisted per user — the SAME account preferences the web Brain chat reads.
  const runShapingControls = useBrainAccountPreferences();
  const { applyRoomSnapshotRef, currentSnapshotRef, currentSnapshot, refreshFromServer, ensureBoardSession, serverReady, boardLoaded } = useCanvasSession({ canEdit, commitRevision, currentGraphRef, edges, flowRef, hydratedRef, lastSavedGraphRef, nodes, noteSaveState, onBoardLoaded: settleLoadedPhase, pendingViewportRef, persistence, sessionId, sessionOpenCorrelationRef, setAllMembers, setBranchParentId, setCurrentUserId, setEdges: setEdgesOnScreen, setEvermindLiveByNodeId, setLoadingSession, setMembers, setNodes: setNodesOnScreen, setNotice, setPersistedObjectIds, setSelectedId, setSelectedIds, setSessionMode_, setSessionRole, setTimeline: setTimelineOnScreen, setTitle, t, timeline, title, viewportRef });
  // HOW THIS BOARD IS PRESENTED (`lib/canvasLens.ts`) — every lens decision reads this def, never the id.
  const lensState = useCanvasLens({ lens, sessionId, surface, showSurface: setSurfaceState, chooseSurface: setSurface, phase, setPhase, boardLoaded, updateBrainDock, phoneViewport });
  const lensDef = lensState.def;
  const showApp = useCallback(() => setSurface('app'), [setSurface]);
  const openApp = useOpenCanvasApp({ setNodes, showApp });
  useCanvasSessionSync({ activeMemberIdsRef, activePresenceInitializedRef, ensureBoardSession, brainRunStartedAt, canEdit, clearPresence, currentGraphRef, currentUserId, cursorRef, edges, flowRef, followingUserId, hydratedRef, initialSurface, initialFocusId, isComposingPrompt, joinedCollaborator, lastSavedGraphRef, liveSocketRef, loadingSession, mobileViewportFittedRef, nodes, noteSaveState, persistence, presenceLive, presenceRelay, receivePresence, refreshFromServer, revisionRef, serverReady, selectedIds, sendPresence, sessionId, openApp, setSurface, setCurrentUserId, setJoinedCollaborator, setMembers, setNotice, setRealtimeState, setSelectedId, setTimeline: setTimelineOnScreen, t, thinking, timeline, viewportRef });
  const { liveMembers, presenceSelfId } = useCanvasPresence({ currentUserId, flowRef, followingUserId, inRoom, livePresence, members, sharedRoom });

  /**
   * The object the active surface is about, or null. Derived rather than stored alongside the id, so a target that is deleted — by
   * this user, a collaborator or Brain — simply stops resolving, and the effect below returns to the board: a surface with no
   * object renders nothing and offers nothing.
   */
  const surfaceNode = surfaceTarget ? nodes.find((node) => node.id === surfaceTarget) ?? null : null;
  useEffect(() => {
    if (canvasSurfaceDefinition(surface).scope === 'object' && !surfaceNode) exitSurface();
  }, [surface, surfaceNode, exitSurface]);
  const { scopedNodes, scopedNodeIds, effectiveSelectedIds, resolvedScopeMode, scopeLabel } = useCanvasScope({ edges, journalRef, nodes, scopeMode, selectedId, selectedIds, selectedNode, t });
  useCanvasLivePublish({ currentUserId, liveSession, members, persistence, sharedRoom, t });
  // What this board tells the shell; the gate it returns is what a turn started WITHOUT the composer (a per-object action) must also obey.
  const assistantGate = usePublishBoardToShell(sessionId, nodes, thinking);
  const evermindProjectId = useCanvasEvermindProject(nodes, scopedNodes, scopedNodeIds);
  // PRD 51: the Canvas's Brain conversation (the shared hook over the session timeline) and the web chat's own failover wiring.
  const { conversation: canvasConversation, modelSurface: canvasModelSurface, failoverPolicy, failoverControl, pickFallbackModel, windowSources } = useCanvasBrainConversation({ sessionId, timeline, modelSelection, failover: runShapingControls.failover, setFailover: runShapingControls.setFailover, notify: setNotice, evermindProjectId });
  // One gate for whether a direct edit made ON a card can land at all: `updateNodeData` enforces it, the cards use it to decide whether an editing control exists.
  const { lockBlocked } = useCanvasObjectLock({ persistence, selectedId, canEdit, persistedObjectIds, sessionId, setNotice, lockedNotice: t('noticeObjectLocked') });
  const cardsEditable = canEdit && !lockBlocked;

  const syncSocialCampaign = useCanvasSocialCampaignSync({ setNodes, setNotice, tSocial });
  const { nodesRef, framedBoardRef, stage, appendTimeline, edgesRef, updateNodeData, moveDealFromNode, updateWebsiteViewport } = useCanvasBoardModel({ canEdit, canvasTextRef, cardsEditable, edges, layoutViewportRef, lockBlocked, nodes, noteSaveState, setNodes, setNotice, setTimeline, syncSocialCampaign, t });
  const sessionApp = useCanvasSessionApp({ nodes, nodesRef, setNodes, stage, placeAppendedRef, persistence });
  // The session app's workspace manifest: the room stands the agents it declares (a starter kit's app has no code cards).
  const sessionAppStore = sessionApp.app?.store ?? null;
  const sessionAppManifest = useAppManifestText(sessionAppStore);
  const roomSessionApp = useMemo(() => (sessionAppStore ? { id: String(sessionAppStore.id), manifest: sessionAppManifest } : null), [sessionAppStore, sessionAppManifest]);
  const canvasComposer = useCanvasComposer({ app: sessionApp.app, createApp: sessionApp.createApp, selectApp: sessionApp.selectApp, showApp, canEdit, prompt, setPrompt, appendTimeline, messages: canvasConversation.messages });
  // The app the lens expects, made once the loaded board is on screen — before the first turn.
  const entryApp = useCanvasEntryApp({ boardLoaded, nodes, modality: lensDef.appModality, canEdit, appTitle: title.trim() || t('surface.app.defaultAppTitle'), createApp: sessionApp.createApp });

  return {
    loadingSession, realtimeState, sharedRoom, inRoom, persistSnapshot, presenceLive, livePresence, members, joinedCollaborator, allMembers, setAllMembers, pendingInvitations,
    setPendingInvitations, currentUserId, localizedTourDefaults, sectionTour, prepareTourStep, sendPresence, updateBrainDock, toggleFullscreen, setAutoApplyMode, setSessionMode,
    memoryEnabled, memoryLoading, setMemoryMode, runShapingControls, currentSnapshot, boardLoaded, lensState, lensDef, showApp, openApp, liveMembers, presenceSelfId, surfaceNode,
    scopedNodes, scopedNodeIds, effectiveSelectedIds, resolvedScopeMode, scopeLabel, assistantGate, evermindProjectId, canvasConversation, canvasModelSurface, failoverPolicy,
    failoverControl, pickFallbackModel, windowSources, lockBlocked, cardsEditable, nodesRef, framedBoardRef, stage, appendTimeline, edgesRef, updateNodeData, moveDealFromNode,
    updateWebsiteViewport, sessionApp, roomSessionApp, canvasComposer, entryApp,
  };
}
