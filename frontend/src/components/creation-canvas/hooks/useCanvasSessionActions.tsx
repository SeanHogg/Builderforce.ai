/**
 * Everything the board can DO — edit, place, import, build, publish, run, narrate — assembled once for the canvas to hand to its chrome, inspector and cards.
 */
import { useCallback, useMemo } from 'react';
import {
  useCanvasGraph, useCanvasI18nSlice, useCanvasLiveSlice, useCanvasNoticeWriters, useCanvasPanelsSlice, useCanvasSelection, useCanvasSurfaceSlice,
} from '../canvasBoardSlices';
import { useCanvasSessionControls, useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionMetricsSlice, useSessionPanelsSlice, useSessionProposalsSlice } from '../chrome/canvasSessionSlices';
import { canvasNavigate, canvasSurface } from '@/lib/canvasHost';
import { CreationNode, type CreationFlowNode } from '../CreationNode';
import type { CardHandlers } from '../creationNodeProps';
import { useAgentCanvasToolHost } from '@/lib/canvas/agentCanvasTools';
import { useAwaitingServerText } from './useAwaitingServer';
import { builtinAgentSurfaceHref, type BuiltinAgentSurfaceIntent } from '@/lib/team/builtinAgentSurface';
import { useCanvasObjectPlacement } from './useCanvasObjectPlacement';
import { useCanvasConnectedSources } from './useCanvasConnectedSources';
import { useCanvasTeammates } from './useCanvasTeammates';
import { useCanvasFileIntake } from './useCanvasFileIntake';
import { useInterruptedImports } from './useInterruptedImports';
import { useCanvasTemplates } from './useCanvasTemplates';
import { useCanvasBranching } from './useCanvasBranching';
import { useCanvasProjectActions } from './useCanvasProjectActions';
import { useCanvasMockupActions } from './useCanvasMockupActions';
import { useCanvasEvermindActions } from './useCanvasEvermindActions';
import { useCanvasDiagramConversion } from './useCanvasDiagramConversion';
import { useCanvasBrainVocabulary } from './useCanvasBrainVocabulary';
import { useCanvasAgentTesting } from './useCanvasAgentTesting';
import { useCanvasBrainTurn } from './useCanvasBrainTurn';
import { useCanvasProposalReview } from './useCanvasProposalReview';
import { useCanvasFlowBuild } from './useCanvasFlowBuild';
import { useCanvasWorkflowRun } from './useCanvasWorkflowRun';
import { useCanvasPublishing } from './useCanvasPublishing';
import { useCanvasShipPanels } from './useCanvasShipPanels';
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
import { useCanvasArrange } from './useCanvasArrange';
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
import { useCanvasStandup } from './useCanvasStandup';
import { useCanvasBoardDrop } from './useCanvasBoardDrop';
import { useCanvasLensScope, useCanvasRoom, useCanvasSync } from '../canvasRuntimeContext';

/**
 * Everything the board can do, grouped by concern — what `CanvasActionsProvider` publishes (`useCanvasActionGroup`). It is handed nothing: the board, the session, the host's entry and what the canvas derives (the runtime slices) are all read from their providers. Each group
 * is the RESULTS of the hooks that build it (spread, so a result is named once, where its hook is read) — the inspector's board and the
 * session action handlers are built by their own providers from these groups. `publishSite` leaves separately: it is the sites context's.
 */
export function useCanvasSessionActions() {
  const { boardLoaded, cardsEditable, stage, updateNodeData, moveDealFromNode } = useCanvasSync();
  const { lensDef } = useCanvasLensScope();
  const { awaitingServer } = useCanvasRoom();
  const awaitingText = useAwaitingServerText(awaitingServer);
  // The board, the session and the state both own are read, not carried (`canvasBoardSlices`, `canvasSessionContext`).
  const { nodes } = useCanvasGraph();
  const { setSelectedId, setSelectedIds } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { sessionId, persistence } = useCanvasSessionFacts();
  const { canRun } = useCanvasSessionControls();
  const { t, router } = useCanvasI18nSlice();
  const { openNodeInspector, openNodePanel, openInsertPicker } = useCanvasPanelsSlice();
  const { setSurface } = useCanvasSurfaceSlice();
  const { setPresentMode } = useCanvasLiveSlice();
  const { setHistoryOpen } = useSessionPanelsSlice();
  const { setOutcomeMetricsOpen } = useSessionMetricsSlice();
  const { proposedChanges, setProposedChanges, setAcceptedProposalIds, setAutoApplyPending } = useSessionProposalsSlice();
  useBrainObjectMirror();

  const mediaSink = useMemo(() => boardMediaSink(sessionId), [sessionId]);
  const datasetImport = useCanvasDatasetImport({ mediaSink });
  useCanvasHistoryCheckpoint();
  const editing = useCanvasEditing();
  const { selectionIds, redo, undo, deleteObjects, duplicateObjects, copyObjects, pasteSelection, openFrame, deleteNodeFromCard } = editing;

  const presentation = useCanvasPresentation({ copyObjects, deleteObjects, duplicateObjects, pasteSelection, redo, selectionIds, undo });
  const datasetViews = useCanvasDatasetViews();
  const interaction = useCanvasInteraction();
  const { openBrainDock, revealBrainDock } = interaction;
  const placement = useCanvasObjectPlacement();
  const { addAtCenter, placeChoiceAt, appendAtCenter } = placement;
  useCanvasEntryObject({ entry: lensDef.entryObject, boardLoaded, openObject: (surfaceId, id) => setSurface(surfaceId, id), createObject: (kind) => appendAtCenter(kind, { title: t('surface.media.defaultVideoTitle'), status: 'Draft' }).id });
  const connectedSources = useCanvasConnectedSources();
  const { seatTeammate } = useCanvasTeammates({ addAtCenter });
  const fileIntake = useCanvasFileIntake({ addAtCenter, attachmentBytesStrategy: datasetImport.attachmentBytesStrategy, mediaSink, openBrainDock: revealBrainDock, seatTeammate });
  useInterruptedImports({ boardLoaded, importCard: fileIntake.importCard });
  const templates = useCanvasTemplates(awaitingText);
  const branching = useCanvasBranching(awaitingText);
  const projectActions = useCanvasProjectActions(awaitingText);
  const mockupActions = useCanvasMockupActions();
  const evermindActions = useCanvasEvermindActions();
  const standup = useCanvasStandup();
  const boardDrop = useCanvasBoardDrop({ addFilesToCanvas: fileIntake.addFilesToCanvas, seatTeammate, placeChoiceAt });
  const { convertObjectToDiagram } = useCanvasDiagramConversion();

  const { canvasActions } = useCanvasBrainVocabulary({ buildSocialFeedNode: connectedSources.buildSocialFeedNode, convertObjectToDiagram, socialAccountGate: connectedSources.socialAccountGate });
  // Agent World phase E: a granted workforce agent's canvas tools run these same actions on this board, staged for review.
  useAgentCanvasToolHost({ sessionId: persistence === 'server' ? sessionId : null, awaitingServer, canvasActions, stage, proposedChanges, setProposedChanges, setAcceptedProposalIds, setAutoApplyPending });
  const agentTesting = useCanvasAgentTesting();
  const { evaluateCanvas } = useCanvasBrainTurn({ canvasActions });
  const proposalReview = useCanvasProposalReview({ evaluateCanvas });
  const flowBuild = useCanvasFlowBuild();
  const workflowRun = useCanvasWorkflowRun({ buildFlowFromFrame: flowBuild.buildFlowFromFrame, resolveWorkflowNode: flowBuild.resolveWorkflowNode });
  const { runWorkflow, compileWorkflow } = workflowRun;
  const publishing = useCanvasPublishing();
  const shipPanels = useCanvasShipPanels();
  const publishSite = useSitePublish({ nodes, publishApp: publishing.publishApp, publishWebsite: publishing.publishWebsite, openReleases: shipPanels.openReleasesPanel });
  const creative = useCanvasCreativeGeneration();
  const { exportArtifact } = useCanvasArtifactExport();
  const files = useCanvasFiles({ exportArtifact });
  const cardActs = useCanvasCardActs();

  // Brain's queued object actions, one at a time (select the object, perform the action, drop one whose object has gone).
  useCanvasBrainActionQueue({
    handlers: {
      compileWorkflow, runWorkflow, publishWebsite: publishSite, publishApp: publishSite, openBuild: publishing.openBuild, generateVideo: creative.generateVideo, convertObjectToDiagram,
      runCreativeAction: creative.runCreativeAction, ...datasetViews, expandProject: projectActions.expandProject, compareProjects: projectActions.compareProjects,
      expandMockupSet: mockupActions.expandMockupSet, deliverMockup: mockupActions.deliverMockup, startStandup: standup.startStandup, runPollAction: cardActs.runPollAction,
      openEvermindTraining: evermindActions.openEvermindTraining, evaluateEvermind: evermindActions.evaluateEvermind, evaluateReleaseGate: cardActs.evaluateReleaseGate,
      runCardActOnObject: cardActs.runCardActOnObject, exportArtifact, setPresentMode, setNotice, t,
    },
  });
  const history = useCanvasHistory(awaitingText);

  const cleanLayout = useCanvasArrange();
  const renderedBoard = useCanvasRenderedBoard();
  const turnQueue = useCanvasTurnQueue({ evaluateCanvas, exportArtifact });
  const { startCanvasTurnRef, exportFromNode } = turnQueue;
  const resume = useCanvasResumeShares({ startCanvasTurnRef, awaitingText });
  /**
   * `runWorkflow` closes over the objects and the selection, so it is a new function on every edit and every selection. It is read
   * through a ref so that `renderThreeDCard` keeps its identity and the cards on screen are not redrawn for it.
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
  /** What a person may do on an object, from its card or from the tools over its open surface. What changes the board is there only for an editor. */
  const cardHandlers = useMemo<CardHandlers>(() => ({
    canRun, onRun: runWorkflowFromNode, onExport: exportFromNode, onOpenBuiltinAgent: openBuiltinAgentSurfaceFromNode, onOpenPanel: openNodePanel,
    onOpenSurface: (nodeId, surface) => setSurface(surface, nodeId), onOpenFrame: openFrame, onRevealObject: files.revealObject,
    ...(cardsEditable ? { onEditData: updateNodeData, onMoveDeal: moveDealFromNode, onDeleteNode: deleteNodeFromCard, onInsertFrom: openInsertPicker } : {}),
    onOpenDetails: (nodeId, focus) => {
      setHistoryOpen(false); setOutcomeMetricsOpen(false);
      // Asking for a specific section (knowledge, test, evaluation, delivery) is asking
      // for the WIDE panel directly — the short one has no such section to scroll to.
      setSelectedId(nodeId); setSelectedIds([nodeId]); openNodeInspector(nodeId, focus || null);
    },
  }), [canRun, cardsEditable, deleteNodeFromCard, exportFromNode, files.revealObject, moveDealFromNode, openBuiltinAgentSurfaceFromNode, openFrame, openInsertPicker, openNodeInspector, openNodePanel, runWorkflowFromNode, setHistoryOpen, setOutcomeMetricsOpen, setSelectedId, setSelectedIds, setSurface, updateNodeData]);
  /**
   * An object's card, wherever the World shows one: the one component, so no two readings disagree about what an object looks like.
   * The host draws its own selection, and may answer a callback itself. Brain reaches its card through BrainSurfaceProvider, not
   * from here: a per-token dependency would redraw every card on every streamed word.
   */
  const renderThreeDCard = useCallback((node: CreationFlowNode, own?: Partial<CardHandlers>) => (
    <CreationNode id={node.id} data={node.data} selected={false} {...cardHandlers} {...own} />
  ), [cardHandlers]);
  const diagnostics = useCanvasDiagnostics({ canvasActions });
  const brain = useCanvasBrainSurface({ cardActBoard: cardActs.cardActBoard, deleteObjects, openBrainDock, revealBrainDock, startCanvasTurnRef });

  return {
    publishSite,
    editing: { ...editing, ...presentation },
    interaction: { ...interaction, ...boardDrop, openBuiltinAgentSurface: openBuiltinAgentSurfaceFromNode },
    intake: {
      ...placement, ...connectedSources, ...fileIntake, ...templates, ...branching, ...projectActions, ...mockupActions, ...evermindActions, ...standup, ...datasetImport, ...datasetViews,
      ...agentTesting, convertObjectToDiagram,
    },
    turns: { canvasActions, ...proposalReview, ...turnQueue },
    publishing: { ...flowBuild, ...workflowRun, ...publishing, ...shipPanels, ...creative },
    files: { ...files, ...cardActs, ...history, exportArtifact },
    view: { cleanLayout, ...renderedBoard, cardHandlers, renderThreeDCard },
    resume,
    diagnostics,
    brain,
  };
}
