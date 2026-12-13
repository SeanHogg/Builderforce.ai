import { useCanvasBoard, useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasRuntime } from '../canvasRuntimeContext';
import { useCanvasActions } from '../canvasActionsContext';
import { useCanvasSessionControls, useCanvasSessionFacts, useCanvasSessionState } from '../chrome/canvasSessionContext';
import { CanvasSidePanels } from '../stage/CanvasSidePanels';
import { CanvasWorkspaceOverlays } from '../stage/CanvasWorkspaceOverlays';
import { CanvasHistoryPanel } from '../stage/CanvasHistoryPanel';
import { CanvasOutcomeMetricsPanel } from '../stage/CanvasOutcomeMetricsPanel';
import { CanvasConversationPanel, CanvasDiagnosticsPanel } from '../stage/CanvasSessionPanels';
import { CanvasChangeSetPanel, CanvasMergePanel } from '../stage/CanvasReviewPanels';

/** Every panel that opens over the board — files, sources, publishing, history, metrics, the conversation log, diagnostics and the two review sheets. No props. */
export function CanvasPanelsRegion() {
  const { canEdit } = useCanvasSessionFacts();
  const { connectedAccountGate } = useCanvasSessionControls();
  const { nodes, setNodes, edges, setSelectedId, setSelectedIds, selectedNode } = useCanvasBoard();
  const {
    title, openNodePanel, gameShipFocus, setGameShipFocus, talktrackOpen, setTalktrackOpen, publishFocus, setPublishFocus, releaseFocus, setReleaseFocus, trainingFocus,
    setTrainingFocus, mergeReview, setMergeReview, thinking, revision,
  } = useCanvasBoardState();
  const {
    historyOpen, setHistoryOpen, history, localCheckpoints, checkpointName, setCheckpointName, conversationOpen, setConversationOpen, diagnosticsOpen, setDiagnosticsOpen,
    outcomeMetricsOpen, setOutcomeMetricsOpen, outcomeMetrics, outcomeMetricsLoading, outcomeMetricsError, timeline, dockPanel, setOutlineHighlightIds, closeDockPanel,
    proposedChanges, acceptedProposalIds, setAcceptedProposalIds,
  } = useCanvasSessionState();
  const { lockBlocked, realtimeState, resolvedScopeMode } = useCanvasRuntime();
  const { files, intake, turns, publishing, diagnostics } = useCanvasActions();
  return <>
    <CanvasSidePanels
      dockPanel={dockPanel} closeDockPanel={closeDockPanel} files={{ sessionFiles: files.sessionFiles, downloadCanvasFile: files.downloadCanvasFile, revealObject: files.revealObject }} addFilesToCanvas={intake.addFilesToCanvas}
      connectedAccountGate={connectedAccountGate} sources={{ importMiroBoard: intake.importMiroBoard, addSocialFeedToBoard: intake.addSocialFeedToBoard, addSocialCampaignToBoard: intake.addSocialCampaignToBoard, boardMedia: intake.boardMedia }}
      gameShipFocus={gameShipFocus} setGameShipFocus={setGameShipFocus} gamePanelTarget={publishing.gamePanelTarget} talktrackOpen={talktrackOpen} setTalktrackOpen={setTalktrackOpen}
      title={title} selectedNode={selectedNode} captureDisabled={!canEdit || lockBlocked} onCapture={intake.addHostCapture} publishFocus={publishFocus} setPublishFocus={setPublishFocus}
      releaseFocus={releaseFocus} setReleaseFocus={setReleaseFocus} nodes={nodes} edges={edges} setSelectedId={setSelectedId} setSelectedIds={setSelectedIds}
      openNodePanel={openNodePanel} setOutlineHighlightIds={setOutlineHighlightIds}
    />
    <CanvasWorkspaceOverlays evermindBuild={publishing.evermindBuild} setEvermindBuild={publishing.setEvermindBuild} trainingFocus={trainingFocus} setTrainingFocus={setTrainingFocus} setNodes={setNodes} />
    <CanvasHistoryPanel
      open={historyOpen} setOpen={setHistoryOpen} history={history} localCheckpoints={localCheckpoints} checkpointName={checkpointName} setCheckpointName={setCheckpointName}
      createCheckpoint={files.createCheckpoint} restoreRevision={files.restoreRevision} restoreLocalCheckpoint={files.restoreLocalCheckpoint}
    />
    <CanvasOutcomeMetricsPanel open={outcomeMetricsOpen} setOpen={setOutcomeMetricsOpen} metrics={outcomeMetrics} loading={outcomeMetricsLoading} error={outcomeMetricsError} onRetry={diagnostics.openOutcomeMetrics} buildProofJourneyDiagnostics={diagnostics.buildProofJourneyDiagnostics} />
    <CanvasConversationPanel open={conversationOpen} setOpen={setConversationOpen} timeline={timeline} />
    <CanvasDiagnosticsPanel
      open={diagnosticsOpen} setOpen={setDiagnosticsOpen} revision={revision} realtimeState={realtimeState} objectCount={nodes.length} connectionCount={edges.length}
      thinking={thinking} actionCount={turns.canvasActions.length} scope={resolvedScopeMode} buildDiagnostics={diagnostics.buildDiagnostics}
    />
    <CanvasChangeSetPanel changes={proposedChanges} accepted={acceptedProposalIds} setAccepted={setAcceptedProposalIds} onReject={turns.rejectProposedChanges} onApplyAndAutoApply={turns.applyAndEnableAutoApply} onApply={turns.applyProposedChanges} />
    <CanvasMergePanel review={mergeReview} setReview={setMergeReview} onApply={intake.applyMerge} />
  </>;
}
