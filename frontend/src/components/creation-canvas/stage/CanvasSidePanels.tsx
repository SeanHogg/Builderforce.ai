import { CanvasFilesPanel } from '../CanvasFilesPanel';
import { CanvasTalktrackPanel } from '../CanvasTalktrackPanel';
import { CanvasMiroPanel } from '../CanvasMiroPanel';
import { CanvasSocialPanel } from '../CanvasSocialPanel';
import { CanvasAdsPanel } from '../CanvasAdsPanel';
import { CanvasOutlinePanel } from '../CanvasOutlinePanel';
import { CanvasGamePanel, CanvasPublishPanel, CanvasReleasesPanel, EnvironmentsPanel } from '../canvasLazyPanels';
import { useCanvasFocusSlice, useCanvasGraph, useCanvasPanelsSlice, useCanvasSelection, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionControls, useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useCanvasPhase } from '../phase/CanvasPhaseContext';

/** The panels that open beside the board — the left dock's one panel (exclusivity is the data model), and the ship,
 *  record, publish and release panels — in the order they have always been mounted. Reads everything it needs. */
export function CanvasSidePanels() {
  const { sessionId, notify, boardPath, canEdit } = useCanvasSessionFacts();
  const { connectedAccountGate } = useCanvasSessionControls();
  const { nodes, edges } = useCanvasGraph();
  const { setSelectedId, setSelectedIds, selectedNode } = useCanvasSelection();
  const { title } = useCanvasViewSlice();
  const { openNodePanel } = useCanvasPanelsSlice();
  const { gameShipFocus, setGameShipFocus, talktrackOpen, setTalktrackOpen, publishFocus, setPublishFocus, releaseFocus, setReleaseFocus } = useCanvasFocusSlice();
  const { dockPanel, closeDockPanel, setOutlineHighlightIds } = useSessionDockSlice();
  const { lockBlocked } = useCanvasSync();
  const files = useCanvasActionGroup('files');
  const intake = useCanvasActionGroup('intake');
  const { gamePanelTarget } = useCanvasActionGroup('publishing');
  // The canvas's one Brain turn door, for "Fix with the Brain" on a failed service; null outside a canvas.
  const phase = useCanvasPhase();
  return <>
        {dockPanel === 'files' && <CanvasFilesPanel
          files={files.sessionFiles}
          onOpen={files.revealObject}
          onDownload={files.downloadCanvasFile}
          onClose={closeDockPanel}
          onImportFile={(file) => intake.addFilesToCanvas([file], undefined, 'drive_import')}
          returnTo={boardPath}
          onRequireAccount={connectedAccountGate}
        />}
        {gameShipFocus && gamePanelTarget && <CanvasGamePanel
          open
          onClose={() => setGameShipFocus(null)}
          projectId={gamePanelTarget.projectId}
          game={gamePanelTarget.game}
          onNotice={notify}
        />}
        {/* Always mounted: a walkthrough survives its own panel being closed. */}
        <CanvasTalktrackPanel
          open={talktrackOpen}
          onClose={() => setTalktrackOpen(false)}
          boardTitle={title}
          focus={selectedNode ? { id: selectedNode.id, title: selectedNode.data.title } : null}
          disabled={!canEdit || lockBlocked}
          onCapture={intake.addHostCapture}
          onNotice={notify}
        />
        {publishFocus !== null && sessionId && <CanvasPublishPanel
          open
          onClose={() => setPublishFocus(null)}
          sessionId={sessionId}
          focusObjectId={publishFocus || null}
          onNotice={notify}
        />}
        {releaseFocus !== null && sessionId && <CanvasReleasesPanel
          open
          onClose={() => setReleaseFocus(null)}
          sessionId={sessionId}
          objectId={releaseFocus || null}
          onNotice={notify}
        />}
        {dockPanel === 'miro' && <CanvasMiroPanel
          onImport={intake.importMiroBoard}
          onClose={closeDockPanel}
          // `/settings/integrations`, not `/settings/connectors` — the latter does not
          // exist, and a "Connect Miro" button that 404s is worse than no button.
          // `ConnectorsGallery` lives on this page under the connectors category, which
          // is where a `miro` connection is actually created. No deep-link query here:
          // the page keeps its category and search in local state and reads no params,
          // so `?category=connectors` would be a promise the destination does not keep.
          connectHref="/settings/integrations"
        />}
        {dockPanel === 'social' && <CanvasSocialPanel
          onAddFeed={intake.addSocialFeedToBoard}
          onAddCampaign={intake.addSocialCampaignToBoard}
          boardMedia={intake.boardMedia}
          onClose={closeDockPanel}
        />}
        {dockPanel === 'ads' && <CanvasAdsPanel onClose={closeDockPanel} />}
        {dockPanel === 'environments' && <EnvironmentsPanel onClose={closeDockPanel} onAskBrain={phase?.askBrain} />}
        {dockPanel === 'outline' && <CanvasOutlinePanel
          nodes={nodes}
          edges={edges}
          onFocus={(nodeId, rect) => { setSelectedId(nodeId); setSelectedIds([nodeId]); openNodePanel(nodeId, 'config', rect); }}
          onClose={closeDockPanel}
          onVisibleChange={setOutlineHighlightIds}
        />}
  </>;
}
