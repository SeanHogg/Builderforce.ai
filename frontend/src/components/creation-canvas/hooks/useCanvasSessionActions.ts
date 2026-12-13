/**
 * Everything the board can DO — edit, place, import, build, publish, run, narrate — assembled once for the canvas to hand to its chrome, inspector and cards.
 */
import { useCallback, useMemo } from 'react';
import type { NodeTypes } from '@xyflow/react';
import { useCanvasCleanLayout } from '@/components/canvas/CanvasCommands';
import { useCanvasBoard, useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasSessionControls, useCanvasSessionFacts, useCanvasSessionState } from '../chrome/canvasSessionContext';
import { CanvasNodeFace } from '@/components/canvas/CanvasNodeFace';
import { useCanvas3DControls } from '@/components/canvas/canvas3dControls';
import { canvasNavigate, canvasSurface } from '@/lib/canvasHost';
import { CreationNode, type CreationFlowNode } from '../CreationNode';
import { useAgentCanvasToolHost } from '@/lib/canvas/agentCanvasTools';
import { builtinAgentSurfaceHref, type BuiltinAgentSurfaceIntent } from '@/lib/team/builtinAgentSurface';
import type { CanvasInspectorValue } from '../inspector/inspectorContext';
import { useCanvasObjectPlacement } from './useCanvasObjectPlacement';
import { useCanvasConnectedSources } from './useCanvasConnectedSources';
import { useCanvasTeammates } from './useCanvasTeammates';
import { useCanvasFileIntake } from './useCanvasFileIntake';
import { useCanvasTemplates } from './useCanvasTemplates';
import { useCanvasBranching } from './useCanvasBranching';
import { useCanvasProjectActions } from './useCanvasProjectActions';
import { useCanvasEvermindActions } from './useCanvasEvermindActions';
import { useCanvasDiagramConversion } from './useCanvasDiagramConversion';
import { useCanvasBrainVocabulary } from './useCanvasBrainVocabulary';
import { useCanvasAgentTesting } from './useCanvasAgentTesting';
import { useCanvasBrainTurn } from './useCanvasBrainTurn';
import { useCanvasProposalReview } from './useCanvasProposalReview';
import { useCanvasFlowBuild } from './useCanvasFlowBuild';
import { useCanvasWorkflowRun } from './useCanvasWorkflowRun';
import { useCanvasPublishing } from './useCanvasPublishing';
import { useSitePublish } from './useSitePublish';
import { useCanvasCreativeGeneration } from './useCanvasCreativeGeneration';
import { useCanvasArtifactExport } from './useCanvasArtifactExport';
import { useCanvasHistory } from './useCanvasHistory';
import { useCanvasRenderedBoard } from './useCanvasRenderedBoard';
import { useCanvasDiagnostics } from './useCanvasDiagnostics';
import { useCanvasBrainActionQueue } from './useCanvasBrainActionQueue';
import { useCanvasBrainSurface } from './useCanvasBrainSurface';
import { useCanvasDatasetImport } from './useCanvasDatasetImport';
import { boardMediaSink } from '../canvasFileDrop';
import { useCanvasHistoryCheckpoint } from './useCanvasHistoryCheckpoint';
import { useBrainObjectMirror } from './useBrainObjectMirror';
import { useCanvasEditing } from './useCanvasEditing';
import { useCanvasPresentation } from './useCanvasPresentation';
import { useCanvasDatasetViews } from './useCanvasDatasetViews';
import { useCanvasInteraction } from './useCanvasInteraction';
import { useCanvasFiles } from './useCanvasFiles';
import { useLatestRef } from './useLatestRef';
import { useCanvasCardActs } from './useCanvasCardActs';
import { useCanvasTurnQueue } from './useCanvasTurnQueue';
import { useCanvasResumeShares } from './useCanvasResumeShares';
import { useCanvasEntryObject } from './useCanvasEntryObject';
import { canvasMinimapColor } from '../stage/CanvasBoardFlow';
import { useCanvasStandup } from './useCanvasStandup';
import { useCanvasBoardDrop } from './useCanvasBoardDrop';
import { manifestAgentCards } from '@/lib/canvas/manifestAgents';
import { useCanvasHost } from '../canvasHostContext';
import { useCanvasRuntime } from '../canvasRuntimeContext';

/**
 * Everything the board can do, grouped by concern — what `CanvasActionsProvider` publishes (`useCanvasActions`). It is handed NOTHING:
 * the board, the session, the host's entry and what the canvas derives (`useCanvasRuntime`) are all read from their providers.
 * `publishSite` and `inspectorValue` leave it separately: they are the sites context's (`CanvasSitesProvider`).
 */
export function useCanvasSessionActions() {
  const { initialFocusId, initialPrompt, stageActive } = useCanvasHost();
  const {
    sharedRoom, inRoom, persistSnapshot, presenceLive, realtimeState, members, livePresence, joinedCollaborator, allMembers, pendingInvitations, currentUserId, localizedTourDefaults,
    sendPresence, updateBrainDock, setAutoApplyMode, memoryEnabled, runShapingControls, currentSnapshot, boardLoaded, lensDef, openApp, liveMembers, presenceSelfId, scopedNodes,
    scopedNodeIds, effectiveSelectedIds, resolvedScopeMode, assistantGate, evermindProjectId, canvasConversation, canvasModelSurface, failoverPolicy, pickFallbackModel, windowSources,
    lockBlocked, cardsEditable, nodesRef, framedBoardRef, stage, appendTimeline, edgesRef, updateNodeData, moveDealFromNode, updateWebsiteViewport, sessionApp, roomSessionApp,
    canvasComposer, entryApp,
  } = useCanvasRuntime();
  // The board, the session and the state both own are read, not carried (`canvasBoardContext`, `canvasSessionContext`).
  const { nodes, setNodes, edges, setEdges, setSelectedId, setSelectedIds, setNotice, flowRef, flowWrapRef } = useCanvasBoard();
  const { sessionId, persistence, role: sessionRole, canEdit } = useCanvasSessionFacts();
  const { canRun } = useCanvasSessionControls();
  const {
    fmt, locale, t, canvasText, canvasNotices, templateText, tMiro, tSocial, tStep, tPoll, importLabel, errorText, router, guestLimit, setGuestLimit,
    describeTurnError, setModelRefusal, modeGate, toast, setEvermindLiveByNodeId, inspectorFocus, setInspectorFocus, setScopeMode, connectionKind, connectionStyle,
    setConnectionStyleState, title, comparisonModelIds, surfaceDef, setSurface, setTemplateOpen, setNodePanel, openNodeInspector, openNodePanel, setObjectPicker,
    openInsertPicker, presentMode, presentModeRef, setPresentMode, drawing, canvasGesture, branchParentId, mergeReview, setMergeReview, frameFocus, setFrameFocus,
    setTrainingFocus, gameShipFocus, setGameShipFocus, setPublishFocus, setReleaseFocus, creatingBuild, setCreatingBuild, setFramePresets, setServerTemplates,
    prompt, setPrompt, thinking, brainTrace, setActiveAgentIds, modelSelection, hydratedRef, revisionRef, commitRevision, lastSavedGraphRef, currentGraphRef,
    saveInFlightRef, viewportRef, cursorRef, revealObjectRef, inFlightRequestRef, inFlightUseCaseIdRef, turnScopeRef, turnToolCallsRef, drawingPointsRef,
    initialPromptSubmittedRef, modelComparisonStartedRef, autoApplyRef,
  } = useCanvasBoardState();
  const {
    presentStep, setPresentStep, setHistoryOpen, setHistory, setLocalCheckpoints, checkpointName, setCheckpointName, setDiagnosticsOpen, setOutcomeMetricsOpen,
    setOutcomeMetrics, setOutcomeMetricsLoading, setOutcomeMetricsError, timeline, setBrainDock, proposedChanges, setProposedChanges, acceptedProposalIds,
    setAcceptedProposalIds, autoApplyPending, setAutoApplyPending, sessionMode, setPendingBrainActions, setPersistedObjectIds, datasetRowLimit,
  } = useCanvasSessionState();
  useBrainObjectMirror();

  const mediaSink = useMemo(() => boardMediaSink(sessionId), [sessionId]);
  const { attachmentBytesStrategy, importDataset } = useCanvasDatasetImport({ canvasText, datasetRowLimit, fmt, importLabel, mediaSink, t }); useCanvasHistoryCheckpoint();
  const { selectionIds, redo, undo, deleteObjects, duplicateSelection, copySelection, pasteSelection, openFrame, deleteNodeFromCard, alignSelection, frameSelection, togglePlacementLock, toggleHidden, deleteSelection, exitFrame } = useCanvasEditing({ cardsEditable, nodesRef, setFrameFocus, setNodePanel, setScopeMode, t });

  /**
   * The commands the 3D scene publishes while it is on screen, and `null` in the
   * flat view. Everything the canvas can do to its own camera — focus, zoom, fit
   * — routes through this so there is ONE action per command that means the right
   * thing in whichever view is live, rather than a control that quietly dies in
   * the other one.
   */
  const threeDControls = useCanvas3DControls();
  /**
   * Whether this canvas's objects are on screen and workable. The registry answers
   * for every surface but one: the room, whose session is a read-only diorama until
   * it is opened at full size — and the projection says it is up by publishing its
   * controls. Read once here, so the selection toolbar and the large-session notice
   * cannot disagree about it.
   */
  const objectsOnScreen = surfaceDef.showsObjects || threeDControls !== null;
  const { presentationSteps, movePresentation, focusSelection } = useCanvasPresentation({ copySelection, deleteObjects, duplicateSelection, pasteSelection, presentMode, presentModeRef, presentStep, redo, selectionIds, setPresentMode, setPresentStep, threeDControls, undo });
  const { visualizeDataset, plotDataset, profileDataset } = useCanvasDatasetViews({ canvasText, fmt, openNodeInspector });
  const { openBrainDock, setConnectionStyle, onCanvasPointerDown, onCanvasPointerMove, onCanvasPointerUp, onCanvasPointerCancel, onCanvasPointerLeave, onCanvasNodesChange, onConnect, connectionProps, onNodeClick, onSelectionChange, clearSelection, onViewportChange, interactionProps } = useCanvasInteraction({ canvasGesture, connectionKind, connectionStyle, currentSnapshot, cursorRef, drawing, drawingPointsRef, framedBoardRef, guestLimit, hydratedRef, openNodeInspector, openNodePanel, persistSnapshot, presenceLive, sendPresence, setBrainDock, setConnectionStyleState, setDiagnosticsOpen, setHistoryOpen, setInspectorFocus, setOutcomeMetricsOpen, t, title, viewportRef });
  const { addAtCenter, choiceSeed, captureIdeaFromComposer, pickObject, appendAtCenter } = useCanvasObjectPlacement({ cardsEditable, connectionKind, localizedTourDefaults, openNodeInspector, setObjectPicker, setPrompt, t, tStep, timeline }); useCanvasEntryObject({ entry: lensDef.entryObject, boardLoaded, openObject: (surfaceId, id) => setSurface(surfaceId, id), createObject: (kind) => appendAtCenter(kind, { title: t('surface.media.defaultVideoTitle'), status: 'Draft' }).id });
  const { socialAccountGate, buildSocialFeedNode, importMiroBoard, addSocialFeedToBoard, addSocialCampaignToBoard, boardMedia } = useCanvasConnectedSources({ stage, t, tMiro, tSocial });
  const { seatTeammate } = useCanvasTeammates({ addAtCenter, nodesRef, revealObjectRef, setPrompt, t });
  const { addFilesToCanvas, attachCanvasArtifact, addHostCapture, importTranslation } = useCanvasFileIntake({ addAtCenter, attachmentBytesStrategy, importLabel, mediaSink, openBrainDock, seatTeammate, setPrompt, stageActive, t });
  const { applyTemplate, applyServerTemplate, addFramePreset, saveFramePreset } = useCanvasTemplates({ commitRevision, canvasText, locale, revisionRef, setFramePresets, setPersistedObjectIds, setServerTemplates, setTemplateOpen, t, templateText });
  const { createBranch, prepareMerge, applyMerge } = useCanvasBranching({ branchParentId, mergeReview, setMergeReview, t, title });
  const { expandProject, compareProjects, expandMockupSet, deliverMockup, loadProjectQuality } = useCanvasProjectActions({ errorText, openNodeInspector, t });
  const { openEvermindTraining, evaluateEvermind, attachEvermindProject, expandEvermindPipeline } = useCanvasEvermindActions({ openNodeInspector, setEvermindLiveByNodeId, setTrainingFocus, t });

  const { boardProjectId, startStandup } = useCanvasStandup({ t });

  const { fileDragging, onDrop, onCanvasDragEnter, onCanvasDragLeave } = useCanvasBoardDrop({ addFilesToCanvas, seatTeammate, choiceSeed, localizedTourDefaults, openNodeInspector, t });
  const { convertObjectToDiagram } = useCanvasDiagramConversion({ t });

  const { canvasActions } = useCanvasBrainVocabulary({ buildsRef: sessionApp.buildsRef, createApp: sessionApp.createApp, appWritten: sessionApp.appWritten, buildSocialFeedNode, convertObjectToDiagram, effectiveSelectedIds, localizedTourDefaults, nodesRef, resolvedScopeMode, scopedNodeIds, socialAccountGate, stage });
  // Agent World phase E: a granted workforce agent's canvas tools run these same actions on this board, staged for review.
  useAgentCanvasToolHost({ canvasActions, stage, proposedChanges, setProposedChanges, setAcceptedProposalIds, setAutoApplyPending });
  const { addAgentKnowledge, runAgentTest } = useCanvasAgentTesting({ canvasNotices, describeTurnError, modelSelection, runShaping: runShapingControls.runShaping, t });
  const { evaluateCanvas } = useCanvasBrainTurn({ appendTimeline, autoApplyRef, canvasActions, canvasNotices, currentUserId, describeTurnError, effectiveSelectedIds, evermindProjectId, inFlightRequestRef, inFlightUseCaseIdRef, turnScopeRef, initialPromptSubmittedRef, members, memoryEnabled, modeGate, modelSelection, runShaping: runShapingControls.runShaping, pickFallbackModel, windowSources, prompt, resolvedScopeMode, scopedNodeIds, scopedNodes, sessionMode, setAcceptedProposalIds, setActiveAgentIds, setAutoApplyPending, setGuestLimit, setModelRefusal, setPrompt, setProposedChanges, stage, t, timeline, title, turnToolCallsRef });
  const { rejectProposedChanges, applyAndEnableAutoApply, applyProposedChanges } = useCanvasProposalReview({ acceptedProposalIds, autoApplyPending, comparisonModelIds, describeTurnError, entryAppPending: entryApp.pending, evaluateCanvas, hydratedRef, initialFocusId, initialPrompt, initialPromptSubmittedRef, modelComparisonStartedRef, proposedChanges, setAcceptedProposalIds, setAutoApplyMode, setAutoApplyPending, setPendingBrainActions, setProposedChanges, setSurface, stage, t, thinking, timeline });
  const { resolveWorkflowNode, buildFlowFromFrame, buildFlow, openEvermindBuild, loadEvermindTemplate, evermindBuild, setEvermindBuild } = useCanvasFlowBuild({ connectionKind, edgesRef, errorText, framedBoardRef, nodesRef, t, updateNodeData });
  const { compileWorkflow, runWorkflow, unpackWorkflow, saveAgent } = useCanvasWorkflowRun({ buildFlowFromFrame, connectionKind, errorText, framedBoardRef, resolveWorkflowNode, t });
  const { publishWebsite, publishApp, openBuild, openReleasesPanel, attachBuild, deleteBuildWorkspace, buildWebsiteWithCode, openGamePanel, openPublishPanel, gamePanelTarget } = useCanvasPublishing({ canEdit: cardsEditable, connectionKind, creatingBuild, gameShipFocus, openApp, provisionApp: sessionApp.provisionApp, setCreatingBuild, setGameShipFocus, setPublishFocus, setReleaseFocus, t });
  const publishSite = useSitePublish({ nodes, publishApp, publishWebsite, openReleases: openReleasesPanel });
  const { generateVideo, runCreativeAction } = useCanvasCreativeGeneration({ errorText, t });
  const { exportArtifact } = useCanvasArtifactExport({ t });
  const { revealObject, walkthroughRef, walkthroughStops, sessionFiles, downloadCanvasFile } = useCanvasFiles({ exportArtifact, revealObjectRef, setInspectorFocus, setSurface, t });
  const { runPollAction, evaluateReleaseGate, runCardActOnObject, cardActBoard } = useCanvasCardActs({ canvasText, nodesRef, setSurface, t, tPoll, updateNodeData });

  // Brain's queued object actions, one at a time (select the object, perform the action, drop one whose object has gone).
  useCanvasBrainActionQueue({
    handlers: { compileWorkflow, runWorkflow, publishWebsite: publishSite, publishApp: publishSite, openBuild, generateVideo, convertObjectToDiagram, runCreativeAction, visualizeDataset, plotDataset, profileDataset, expandProject, compareProjects, expandMockupSet, deliverMockup, startStandup, runPollAction, openEvermindTraining, evaluateEvermind, evaluateReleaseGate, runCardActOnObject, exportArtifact, setPresentMode, setNotice, t },
  });
  const { exportSession, openHistory, createCheckpoint, restoreRevision, restoreLocalCheckpoint } = useCanvasHistory({ checkpointName, setCheckpointName, setHistory, setHistoryOpen, setLocalCheckpoints, t, timeline, title, viewportRef });

  const cleanLayout = useCanvasCleanLayout({ boardRef: flowWrapRef, instanceRef: flowRef, setNodes, edges, padding: .16, maxZoom: .9 });
  const { zoomInAction, zoomOutAction, fitViewAction, framedBoard, roomSceneInput, threeDNodes, describeThreeD, selectThreeDObject, moveThreeDObjects, roomCreations, openRoomCreation } = useCanvasRenderedBoard({ framedBoardRef, minimapColor: canvasMinimapColor, threeDControls });
  const { startCanvasTurnRef, exportFromNode, startCanvasTurn, stopCanvasRun, queuedTurns } = useCanvasTurnQueue({ appendTimeline, assistantGate, evaluateCanvas, exportArtifact, resolvedScopeMode, scopedNodeIds });
  const { tailorResumeFromNode, detachResumeFromNode, createResumeShare, listResumeShares, revokeResumeShare } = useCanvasResumeShares({ setScopeMode, startCanvasTurnRef, t });
  /**
   * The same treatment for `runWorkflow`, which needed it just as badly and was
   * missed.
   *
   * It closes over `resolveWorkflowNode`, which closes over `nodes` AND
   * `selectedNode` — so it changed identity on every board edit and on every
   * SELECTION, which handed React Flow a new `nodeTypes` and remounted every
   * Object on the board each time. Most cards survive a remount because they are
   * pure functions of their data; the ones that fetch do not. The catalog-tool
   * card refetches its definition on mount, so clicking around a board with a
   * diagnostic on it put that card back on "Loading…" indefinitely — one request
   * per selection, hundreds in a session.
   */
  const runWorkflowRef = useLatestRef(runWorkflow);
  const runWorkflowFromNode = useCallback((nodeId: string) => { runWorkflowRef.current(nodeId); }, [runWorkflowRef]);
  const openBuiltinAgentSurface = useCallback((nodeId: string, intent: BuiltinAgentSurfaceIntent) => {
    const node = nodes.find((candidate) => candidate.id === nodeId);
    const href = builtinAgentSurfaceHref(node?.data.agentDomain, node?.data.agentSeat, intent);
    if (!href) return;
    // Web navigation stays inside the app shell, where the destination opens as
    // a side panel over this still-mounted canvas. The editor host owns its own
    // navigation contract.
    if (canvasSurface() === 'vscode') canvasNavigate(href);
    else router.push(href);
  }, [nodes, router]);
  const openBuiltinAgentSurfaceRef = useLatestRef(openBuiltinAgentSurface);
  const openBuiltinAgentSurfaceFromNode = useCallback((nodeId: string, intent: BuiltinAgentSurfaceIntent) => {
    openBuiltinAgentSurfaceRef.current(nodeId, intent);
  }, [openBuiltinAgentSurfaceRef]);
  // Brain reaches its Object through BrainSurfaceProvider, not through this memo:
  // a per-token dependency here would hand React Flow a new nodeTypes object and
  // remount every Object on the board on every streamed word.
  /** The inspector's board — see `inspector/inspectorContext.tsx`. */
  const removeConnection = useCallback((edgeId: string) => setEdges((current) => current.filter((edge) => edge.id !== edgeId)), [setEdges]);
  const convertDiagramFromInspector = useCallback(async (nodeId: string, format: string, diagramId?: string) => {
    const result = await convertObjectToDiagram(nodeId, format, diagramId);
    return result.ok ? t(diagramId && diagramId !== '__new__' ? 'diagramAddedStatus' : 'diagramCreatedStatus') : result.error || t('drawioAppendFailed');
  }, [convertObjectToDiagram, t]);
  const askBrainFromInspector = useCallback((request: string) => { openBrainDock(); startCanvasTurn(request); }, [startCanvasTurn, openBrainDock]);
  const inspectorValue = useMemo<CanvasInspectorValue>(() => ({
    nodes, edges, focus: inspectorFocus, timeline, brainTrace, sessionId, persistence, role: sessionRole, editable: canEdit && !lockBlocked, members, creatingBuild,
    updateNodeData, updateWebsiteViewport, runWorkflow, publishWebsite: publishSite, openBuild, attachBuild, deleteBuildWorkspace, buildWebsiteWithCode,
    generateVideo, runCreativeAction, openGamePanel, openPublishPanel, openReleasesPanel, unpackWorkflow, compileWorkflow, buildFlow,
    openEvermindBuild, loadEvermindTemplate, openBuiltinAgent: openBuiltinAgentSurfaceFromNode, addAgentKnowledge, runAgentTest,
    convertDiagram: convertDiagramFromInspector, exportArtifact,
    removeConnection, saveAgent, saveFramePreset, expandProject, loadProjectQuality, compareProjects, deliverMockup, expandMockupSet,
    importDataset, visualizeDataset, plotDataset, profileDataset, attachEvermindProject, expandEvermindPipeline, trainEvermind: openEvermindTraining,
    startStandup, askBrain: askBrainFromInspector,
    resumeTailor: tailorResumeFromNode, resumeDetach: detachResumeFromNode, resumeShare: createResumeShare, resumeSharesList: listResumeShares, resumeShareRevoke: revokeResumeShare,
  }), [addAgentKnowledge, askBrainFromInspector, attachBuild, attachEvermindProject, brainTrace, buildFlow, buildWebsiteWithCode, canEdit, compareProjects, compileWorkflow, convertDiagramFromInspector, createResumeShare, creatingBuild, deleteBuildWorkspace, deliverMockup, detachResumeFromNode, edges, expandEvermindPipeline, expandMockupSet, expandProject, exportArtifact, generateVideo, importDataset, inspectorFocus, listResumeShares, loadEvermindTemplate, loadProjectQuality, lockBlocked, members, nodes, openBuild, openBuiltinAgentSurfaceFromNode, openEvermindBuild, openEvermindTraining, openGamePanel, openPublishPanel, openReleasesPanel, persistence, plotDataset, profileDataset, publishSite, removeConnection, revokeResumeShare, runAgentTest, runCreativeAction, runWorkflow, saveAgent, saveFramePreset, sessionId, sessionRole, startStandup, tailorResumeFromNode, timeline, unpackWorkflow, updateNodeData, updateWebsiteViewport, visualizeDataset]);
  const canvasNodeTypes = useMemo<NodeTypes>(() => ({
    creation: (props) => <CreationNode {...props} canRun={canRun} onRun={runWorkflowFromNode} onExport={exportFromNode} onOpenBuiltinAgent={openBuiltinAgentSurfaceFromNode} onOpenPanel={openNodePanel} onInsertFrom={openInsertPicker} onOpenSurface={(nodeId, surface) => setSurface(surface, nodeId)} onOpenFrame={openFrame} onRevealObject={revealObject} {...(cardsEditable ? { onEditData: updateNodeData, onMoveDeal: moveDealFromNode, onDeleteNode: deleteNodeFromCard } : {})} onOpenDetails={(nodeId, focus) => {
      setDiagnosticsOpen(false); setHistoryOpen(false); setOutcomeMetricsOpen(false);
      // Asking for a specific section (knowledge, test, evaluation, delivery) is asking
      // for the WIDE panel directly — the short one has no such section to scroll to.
      setSelectedId(nodeId); setSelectedIds([nodeId]); openNodeInspector(nodeId, focus || null);
    }} />,
  }), [canRun, cardsEditable, deleteNodeFromCard, exportFromNode, moveDealFromNode, openBuiltinAgentSurfaceFromNode, openFrame, openInsertPicker, openNodeInspector, openNodePanel, revealObject, runWorkflowFromNode, setDiagnosticsOpen, setHistoryOpen, setOutcomeMetricsOpen, setSelectedId, setSelectedIds, setSurface, updateNodeData]);
  /**
   * An object in the 3D space is drawn by the component that draws it on the board —
   * a website shows its page, an agent its latest response — so the two readings of
   * one board cannot disagree about what an object looks like. Depends on the node
   * types alone, so each face redraws only when its own object changes.
   */
  const renderThreeDCard = useCallback(
    (node: CreationFlowNode) => <CanvasNodeFace node={node} nodeTypes={canvasNodeTypes} />,
    [canvasNodeTypes],
  );
  const { openOutcomeMetrics, openDiagnostics, buildDiagnostics, buildProofJourneyDiagnostics } = useCanvasDiagnostics({ allMembers, canvasActions, conv: canvasConversation, currentGraphRef, effectiveSelectedIds, failoverPolicy, modelSurface: canvasModelSurface, lastSavedGraphRef, pendingInvitations, proposedChanges, realtimeState, resolvedScopeMode, revisionRef, saveInFlightRef, scopedNodes, sessionMode, setDiagnosticsOpen, setHistoryOpen, setOutcomeMetrics, setOutcomeMetricsError, setOutcomeMetricsLoading, setOutcomeMetricsOpen, t, thinking, title, toast });
  const { brainSurfaceOpen, brainPlacement, rosterMembers, seatedAgents, agentNodes, boardBridge, spacePresence, brainDockReserved, brainSurface, brainMessages, brainReveal, brainRunning, brainRunShownStartedAt, brainNode, brainCollaborators, replayBrainMessage, answerBrainQuestion, guestSignupPrompt, roomOccupants, roomSpeechBySeat, revealSpeechInChat, rosterSelfId, brainUnreadReplies, brainRefusal, brainContextUsage } = useCanvasBrainSurface({ brainMessages: canvasConversation.messages, brainRatings: canvasConversation.ratings, rateBrainMessage: canvasConversation.rateMessage, composerCommands: canvasComposer.composerCommands.surface, showExecutionSteps: runShapingControls.showExecutionSteps, setShowExecutionSteps: runShapingControls.setShowExecutionSteps, cardActBoard, cardsEditable, currentUserId, deleteObjects, evermindProjectId, sessionApp: roomSessionApp, inRoom, joinedCollaborator, liveMembers, livePresence, members, openBrainDock, presenceSelfId, sendPresence, sharedRoom, startCanvasTurnRef, updateBrainDock, updateNodeData });
  // The app's manifest agents stand on the board as read-only cards (`manifest:<id>`), beside the board's own objects; not while a frame is focused.
  const boardFlowNodes = useMemo(() => (frameFocus || !agentNodes.length ? framedBoard.nodes : [...framedBoard.nodes, ...manifestAgentCards(framedBoard.nodes, agentNodes) as CreationFlowNode[]]), [agentNodes, frameFocus, framedBoard.nodes]);

  return {
    publishSite, inspectorValue,
    editing: { redo, undo, duplicateSelection, alignSelection, frameSelection, togglePlacementLock, toggleHidden, deleteSelection, exitFrame, presentationSteps, movePresentation, focusSelection },
    interaction: {
      openBrainDock, setConnectionStyle, onCanvasPointerDown, onCanvasPointerMove, onCanvasPointerUp, onCanvasPointerCancel, onCanvasPointerLeave, onCanvasNodesChange, onConnect,
      connectionProps, onNodeClick, onSelectionChange, clearSelection, onViewportChange, interactionProps, fileDragging, onDrop, onCanvasDragEnter, onCanvasDragLeave,
    },
    intake: {
      captureIdeaFromComposer, pickObject, appendAtCenter, importMiroBoard, addSocialFeedToBoard, addSocialCampaignToBoard, boardMedia, addFilesToCanvas, attachCanvasArtifact,
      addHostCapture, importTranslation, applyTemplate, applyServerTemplate, addFramePreset, createBranch, prepareMerge, applyMerge, boardProjectId,
    },
    turns: { canvasActions, rejectProposedChanges, applyAndEnableAutoApply, applyProposedChanges, startCanvasTurn, stopCanvasRun, queuedTurns },
    publishing: { evermindBuild, setEvermindBuild, runWorkflow, openReleasesPanel, openGamePanel, openPublishPanel, gamePanelTarget },
    files: { revealObject, walkthroughRef, walkthroughStops, sessionFiles, downloadCanvasFile, runCardActOnObject, exportSession, openHistory, createCheckpoint, restoreRevision, restoreLocalCheckpoint },
    view: {
      threeDControls, objectsOnScreen, cleanLayout, zoomInAction, zoomOutAction, fitViewAction, framedBoard, roomSceneInput, threeDNodes, describeThreeD, selectThreeDObject,
      moveThreeDObjects, roomCreations, openRoomCreation, canvasNodeTypes, renderThreeDCard, boardFlowNodes,
    },
    resume: { tailorResumeFromNode, detachResumeFromNode, createResumeShare, listResumeShares, revokeResumeShare },
    diagnostics: { openOutcomeMetrics, openDiagnostics, buildDiagnostics, buildProofJourneyDiagnostics },
    brain: {
      brainSurfaceOpen, brainPlacement, rosterMembers, seatedAgents, boardBridge, spacePresence, brainDockReserved, brainSurface, brainMessages, brainReveal, brainRunning,
      brainRunShownStartedAt, brainNode, brainCollaborators, replayBrainMessage, answerBrainQuestion, guestSignupPrompt, roomOccupants, roomSpeechBySeat, revealSpeechInChat,
      rosterSelfId, brainUnreadReplies, brainRefusal, brainContextUsage,
    },
  };
}
