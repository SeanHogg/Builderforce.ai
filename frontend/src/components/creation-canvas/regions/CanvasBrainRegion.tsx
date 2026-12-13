import { useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasRuntime } from '../canvasRuntimeContext';
import { useCanvasActions } from '../canvasActionsContext';
import { useCanvasChat } from '../canvasChatContext';
import { useCanvasSessionFacts, useCanvasSessionState } from '../chrome/canvasSessionContext';
import { CanvasBrainDockHost } from '../stage/CanvasBrainDockHost';
import { CanvasBrainLauncher } from '../stage/CanvasBrainLauncher';

/** The Brain on the edge of the board: the docked conversation (with the prompt as its last row when the prompt is docked) and the launcher that opens it. No props. */
export function CanvasBrainRegion() {
  const { sessionId } = useCanvasSessionFacts();
  const { presentMode, setPresentMode, surfaceDef, thinking } = useCanvasBoardState();
  const { brainDock } = useCanvasSessionState();
  const { updateBrainDock } = useCanvasRuntime();
  const { brain, files } = useCanvasActions();
  const { brainDockDrawn, promptInBrainPanel, promptMoves, composer, conversation } = useCanvasChat();
  return <>
    <CanvasBrainDockHost
      drawn={brainDockDrawn} conversation={conversation} composer={composer} promptInPanel={promptInBrainPanel} {...promptMoves} onHistory={files.openHistory} mode={brain.brainPlacement} preferences={brainDock} updateBrainDock={updateBrainDock}
    />
    <CanvasBrainLauncher
      visible={!presentMode && !brainDock.open && !surfaceDef.brainIsSurface && (brain.brainPlacement === 'docked' || !brain.brainNode)}
      closedHere={!brainDockDrawn && !surfaceDef.brainIsSurface}
      presenting={presentMode} leavePresent={() => setPresentMode(false)}
      boardId={sessionId}
      side={brainDock.side} thinking={thinking} unreadReplies={brain.brainUnreadReplies} updateBrainDock={updateBrainDock}
    />
  </>;
}
