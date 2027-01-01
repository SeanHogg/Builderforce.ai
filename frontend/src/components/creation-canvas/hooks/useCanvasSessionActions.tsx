/**
 * Everything the board can DO — edit, place, import, build, publish, run, narrate — assembled once for the canvas to hand to its chrome, inspector and cards.
 */
import { useCallback, useMemo } from 'react';
import type { NodeTypes } from '@xyflow/react';
import { useCanvasCleanLayout } from '@/components/canvas/CanvasCommands';
import {
  useCanvasFlowRefs, useCanvasFocusSlice, useCanvasGraph, useCanvasI18nSlice, useCanvasLiveSlice, useCanvasNoticeWriters, useCanvasPanelsSlice, useCanvasSelection, useCanvasSurfaceSlice,
} from '../canvasBoardSlices';
import { useCanvasSessionControls, useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionMetricsSlice, useSessionPanelsSlice, useSessionProposalsSlice } from '../chrome/canvasSessionSlices';
import { CanvasNodeFace } from '@/components/canvas/CanvasNodeFace';
import { useCanvas3DControls } from '@/components/canvas/canvas3dControls';
import { canvasNavigate, canvasSurface } from '@/lib/canvasHost';
import { CreationNode, type CreationFlowNode } from '../CreationNode';
import { useAgentCanvasToolHost } from '@/lib/canvas/agentCanvasTools';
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
import { manifestAgentCards } from '@/lib/canvas/manifestAgents';
import { useCanvasLensScope, useCanvasSync } from '../canvasRuntimeContext';

/**
 * Everything the board can do, grouped by concern — what `CanvasActionsProvider` publishes (`useCanvasActionGroup`). It is handed only whether the World is
 * the stage: the board, the session, the host's entry and what the canvas derives (the runtime slices) are all read from their providers. Each group
 * is the RESULTS of the hooks that build it (spread, so a result is named once, where its hook is read) — the inspector's board and the
 * session action handlers are built by their own providers from these groups. `publishSite` leaves separately: it is the sites context's.
 */
export function useCanvasSessionActions({ worldOnStage }: { worldOnStage: boolean }) {
  const { boardLoaded, cardsEditable, stage, updateNodeData, moveDealFromNode } = useCanvasSync();
  const { lensDef } = useCanvasLensScope();
  // The board, the session and the state both own are read, not carried (`canvasBoardSlices`, `canvasSessionContext`).
  const { nodes, setNodes, edges } = useCanvasGraph();
  const { setSelectedId, setSelectedIds } = useCanvasSelection();
  const { setNotice } = useCanvasNoticeWriters();
  const { flowRef, flowWrapRef } = useCanvasFlowRefs();
  const { sessionId, persistence } = useCanvasSessionFacts();
  const { canRun } = useCanvasSessionControls();
  const { t, router } = useCanvasI18nSlice();
  const { openNodeInspector, openNodePanel, openInsertPicker } = useCanvasPanelsSlice();
  const { surfaceDef, setSurface } = useCanvasSurfaceSlice();
  const { frameFocus } = useCanvasFocusSlice();
  const { setPresentMode } = useCanvasLiveSlice();
  const { setHistoryOpen } = useSessionPanelsSlice();
  const { setOutcomeMetricsOpen } = useSessionMetricsSlice();
  const { proposedChanges, setProposedChanges, setAcceptedProposalIds, setAutoApplyPending } = useSessionProposalsSlice();
  useBrainObjectMirror();

  const mediaSink = useMemo(() => boardMediaSink(sessionId), [sessionId]);
  const datasetImport = useCanvasDatasetImport({ mediaSink });
  useCanvasHistoryCheckpoint();
  const editing = useCanvasEditing();
  const { selectionIds, redo, undo, deleteObjects, duplicateSelection, copySelection, pasteSelection, openFrame, deleteNodeFromCard } = editing;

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
  const presentation = useCanvasPresentation({ copySelection, deleteObjects, duplicateSelection, pasteSelection, redo, selectionIds, threeDControls, undo });
  const datasetViews = useCanvasDatasetViews();
  const interaction = useCanvasInteraction();
  const { openBrainDock } = interaction;
  const placement = useCanvasObjectPlacement();
  const { addAtCenter, choiceSeed, appendAtCenter } = placement;
  useCanvasEntryObject({ entry: lensDef.entryObject, boardLoaded, openObject: (surfaceId, id) => setSurface(surfaceId, id), createObject: (kind) => appendAtCenter(kind, { title: t('surface.media.defaultVideoTitle'), status: 'Draft' }).id });
  const connectedSources = useCanvasConnectedSources();
  const { seatTeammate } = useCanvasTeammates({ addAtCenter });
  const fileIntake = useCanvasFileIntake({ addAtCenter, attachmentBytesStrategy: datasetImport.attachmentBytesStrategy, mediaSink, openBrainDock, seatTeammate });
  useInterruptedImports({ boardLoaded, importCard: fileIntake.importCard });
  const templates = useCanvasTemplates();
  const branching = useCanvasBranching();
  const projectActions = useCanvasProjectActions();
  const mockupActions = useCanvasMockupActions();
  const evermindActions = useCanvasEvermindActions();
  const standup = useCanvasStandup();
  const boardDrop = useCanvasBoardDrop({ addFilesToCanvas: fileIntake.addFilesToCanvas, seatTeammate, choiceSeed });
  const { convertObjectToDiagram } = useCanvasDiagramConversion();

  const { canvasActions } = useCanvasBrainVocabulary({ buildSocialFeedNode: connectedSources.buildSocialFeedNode, convertObjectToDiagram, socialAccountGate: connectedSources.socialAccountGate });
  // Agent World phase E: a granted workforce agent's canvas tools run these same actions on this board, staged for review.
  useAgentCanvasToolHost({ sessionId: persistence === 'server' ? sessionId : null, canvasActions, stage, proposedChanges, setProposedChanges, setAcceptedProposalIds, setAutoApplyPending });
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
  const files = useCanvasFiles({ exportArtifact, worldOnStage });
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
  const history = useCanvasHistory();

  const cleanLayout = useCanvasCleanLayout({ boardRef: flowWrapRef, instanceRef: flowRef, setNodes, edges, padding: .16, maxZoom: .9 });
  const renderedBoard = useCanvasRenderedBoard();
  const turnQueue = useCanvasTurnQueue({ evaluateCanvas, exportArtifact });
  const { startCanvasTurnRef, exportFromNode } = turnQueue;
  const resume = useCanvasResumeShares({ startCanvasTurnRef });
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
  const canvasNodeTypes = useMemo<NodeTypes>(() => ({
    creation: (props) => <CreationNode {...props} canRun={canRun} onRun={runWorkflowFromNode} onExport={exportFromNode} onOpenBuiltinAgent={openBuiltinAgentSurfaceFromNode} onOpenPanel={openNodePanel} onInsertFrom={openInsertPicker} onOpenSurface={(nodeId, surface) => setSurface(surface, nodeId)} onOpenFrame={openFrame} onRevealObject={files.revealObject} {...(cardsEditable ? { onEditData: updateNodeData, onMoveDeal: moveDealFromNode, onDeleteNode: deleteNodeFromCard } : {})} onOpenDetails={(nodeId, focus) => {
      setHistoryOpen(false); setOutcomeMetricsOpen(false);
      // Asking for a specific section (knowledge, test, evaluation, delivery) is asking
      // for the WIDE panel directly — the short one has no such section to scroll to.
      setSelectedId(nodeId); setSelectedIds([nodeId]); openNodeInspector(nodeId, focus || null);
    }} />,
  }), [canRun, cardsEditable, deleteNodeFromCard, exportFromNode, files.revealObject, moveDealFromNode, openBuiltinAgentSurfaceFromNode, openFrame, openInsertPicker, openNodeInspector, openNodePanel, runWorkflowFromNode, setHistoryOpen, setOutcomeMetricsOpen, setSelectedId, setSelectedIds, setSurface, updateNodeData]);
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
  const diagnostics = useCanvasDiagnostics({ canvasActions });
  const brain = useCanvasBrainSurface({ cardActBoard: cardActs.cardActBoard, deleteObjects, openBrainDock, startCanvasTurnRef });
  // The app's manifest agents stand on the board as read-only cards (`manifest:<id>`), beside the board's own objects; not while a frame is focused.
  const { agentNodes } = brain;
  const boardFlowNodes = useMemo(() => (frameFocus || !agentNodes.length ? renderedBoard.framedBoard.nodes : [...renderedBoard.framedBoard.nodes, ...manifestAgentCards(renderedBoard.framedBoard.nodes, agentNodes) as CreationFlowNode[]]), [agentNodes, frameFocus, renderedBoard.framedBoard.nodes]);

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
    view: { threeDControls, objectsOnScreen, cleanLayout, ...renderedBoard, canvasNodeTypes, renderThreeDCard, boardFlowNodes },
    resume,
    diagnostics,
    brain,
  };
}
