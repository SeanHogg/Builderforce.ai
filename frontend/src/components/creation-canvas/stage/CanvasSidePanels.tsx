import { useCallback } from 'react';
import { CanvasDockContent } from './CanvasDockContent';
import { CanvasTalktrackPanel } from '../CanvasTalktrackPanel';
import { CanvasGamePanel, CanvasPublishPanel, CanvasReleasesPanel } from '../canvasLazyPanels';
import { useCanvasFocusSlice, useCanvasSelection } from '../canvasBoardSlices';
import { useShownBoardName } from '../useShownBoardName';
import { useWorldOnStage } from './useWorldOnStage';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/** The panels that open beside the board — the left dock's one panel (exclusivity is the data model), and the ship,
 *  record, publish and release panels — in the order they have always been mounted. Reads everything it needs. */
export function CanvasSidePanels() {
  const { sessionId, notify, canEdit } = useCanvasSessionFacts();
  // While the World is the stage, an open dock is drawn in its ONE object panel (`useDockPanelView`), never beside it too.
  const worldOnStage = useWorldOnStage();
  const { selectedNode } = useCanvasSelection();
  const title = useShownBoardName();
  const { gameShipFocus, setGameShipFocus, talktrackOpen, setTalktrackOpen, setStopTalktrack, publishFocus, setPublishFocus, releaseFocus, setReleaseFocus } = useCanvasFocusSlice();
  const { lockBlocked } = useCanvasSync();
  const intake = useCanvasActionGroup('intake');
  const { gamePanelTarget } = useCanvasActionGroup('publishing');
  // Stopped from elsewhere, the panel comes out: it says that it is saving, and why when it could not.
  const onRecording = useCallback((stop: (() => void) | null) => setStopTalktrack(() => stop && (() => { setTalktrackOpen(true); stop(); })),
    [setStopTalktrack, setTalktrackOpen]);
  return <>
        {!worldOnStage && <CanvasDockContent />}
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
          onRecording={onRecording}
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
