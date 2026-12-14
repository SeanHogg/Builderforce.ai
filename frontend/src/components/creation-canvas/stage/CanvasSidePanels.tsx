import { CanvasDockContent } from './CanvasDockContent';
import { CanvasTalktrackPanel } from '../CanvasTalktrackPanel';
import { CanvasGamePanel, CanvasPublishPanel, CanvasReleasesPanel } from '../canvasLazyPanels';
import { useCanvasFocusSlice, useCanvasSurfaceSlice, useCanvasSelection, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/** The panels that open beside the board — the left dock's one panel (exclusivity is the data model), and the ship,
 *  record, publish and release panels — in the order they have always been mounted. Reads everything it needs. */
export function CanvasSidePanels() {
  const { sessionId, notify, canEdit } = useCanvasSessionFacts();
  const { surface } = useCanvasSurfaceSlice();
  const { selectedNode } = useCanvasSelection();
  const { title } = useCanvasViewSlice();
  const { gameShipFocus, setGameShipFocus, talktrackOpen, setTalktrackOpen, publishFocus, setPublishFocus, releaseFocus, setReleaseFocus } = useCanvasFocusSlice();
  const { lockBlocked } = useCanvasSync();
  const intake = useCanvasActionGroup('intake');
  const { gamePanelTarget } = useCanvasActionGroup('publishing');
  return <>
        {surface !== 'knowledge' && <CanvasDockContent />}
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
  </>;
}
