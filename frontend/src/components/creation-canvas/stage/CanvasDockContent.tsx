import { CanvasFilesPanel } from '../CanvasFilesPanel';
import { CanvasMiroPanel } from '../CanvasMiroPanel';
import { CanvasSocialPanel } from '../CanvasSocialPanel';
import { CanvasAdsPanel } from '../CanvasAdsPanel';
import { CanvasOutlineActions } from '../CanvasOutlineActions';
import { CanvasOutlinePanel } from '../CanvasOutlinePanel';
import { EnvironmentsPanel } from '../canvasLazyPanels';
import { useCanvasGraph, useCanvasPanelsSlice } from '../canvasBoardSlices';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSync } from '../canvasRuntimeContext';
import { KEEP_PENDING_REMOVAL_PATCH } from '../PendingRemovalNotice';
import { useCanvasSessionControls, useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import { useCanvasPhase } from '../phase/CanvasPhaseContext';
import { useObjectConnection } from '../worldBoard/useObjectConnection';
import { cardResizeChange } from '../worldBoard/worldObjects';

/** The six board tools, in the World drawer or beside another surface. */
export function CanvasDockContent({ inPlace = false }: { inPlace?: boolean }) {
  const { boardPath, canEdit } = useCanvasSessionFacts();
  const { connectedAccountGate } = useCanvasSessionControls();
  const { nodes, edges } = useCanvasGraph();
  const { openNodeInspector, openObjectPicker } = useCanvasPanelsSlice();
  const { dockPanel, closeDockPanel, setOutlineHighlightIds } = useSessionDockSlice();
  const files = useCanvasActionGroup('files');
  const intake = useCanvasActionGroup('intake');
  const editing = useCanvasActionGroup('editing');
  const interaction = useCanvasActionGroup('interaction');
  const connection = useObjectConnection();
  const { updateNodeData } = useCanvasSync();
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
        {dockPanel === 'environments' && <EnvironmentsPanel inPlace={inPlace} onClose={closeDockPanel} onAskBrain={phase?.askBrain} />}
        {dockPanel === 'outline' && <CanvasOutlinePanel
          nodes={nodes}
          edges={edges}
          // The object is what was asked for: its settings would cover it, so they stay closed.
          onFocus={files.revealObject}
          onClose={closeDockPanel}
          onVisibleChange={setOutlineHighlightIds}
          // The picker, and the spot on the ground it then asks for, would be under this panel.
          {...(canEdit && { onAdd: () => { closeDockPanel(); openObjectPicker(); }, renderActions: (node) => <CanvasOutlineActions
            node={node}
            nodes={nodes}
            connections={edges}
            onDisconnect={interaction.removeConnection}
            onConnect={connection.offered ? connection.connect : undefined}
            onMoveIntoFrame={(id, frameId) => editing.moveIntoFrame([id], frameId)}
            onResize={(one, size) => { const resized = cardResizeChange(one, size); if (resized) interaction.onCanvasNodesChange([resized]); }}
            onDuplicate={(id) => editing.duplicateObjects([id])}
            onDelete={(id) => editing.deleteObjects([id])}
            onToggleLock={(id) => editing.toggleObjectsLock([id])}
            onToggleHidden={(id) => editing.toggleObjectsHidden([id])}
            onKeep={(id) => updateNodeData(id, KEEP_PENDING_REMOVAL_PATCH)}
            onSettings={(id) => { files.revealObject(id); openNodeInspector(id); }}
          /> })}
        />}
  </>;
}
