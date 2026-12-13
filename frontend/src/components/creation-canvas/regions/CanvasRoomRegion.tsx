import { useCanvasBoard, useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasRuntime } from '../canvasRuntimeContext';
import { useCanvasActions } from '../canvasActionsContext';
import { CanvasRoomStage } from '../stage/CanvasRoomStage';

/** THE ROOM surface: the 3D projection of the board with the people and agents seated in it. It carries the 3D projection, so the stage router mounts it as a slot. No props. */
export function CanvasRoomRegion() {
  const { edges } = useCanvasBoard();
  const { title, comparisonModelIds } = useCanvasBoardState();
  const { livePresence, sendPresence, effectiveSelectedIds, lensState } = useCanvasRuntime();
  const { brain, view, publishing } = useCanvasActions();
  return <CanvasRoomStage
    title={title} members={brain.roomOccupants} speech={brain.roomSpeechBySeat} onSelectSpeech={brain.revealSpeechInChat} currentUserId={brain.rosterSelfId} live={livePresence}
    onPresence={sendPresence} sceneInput={view.roomSceneInput} brainSurface={brain.brainSurface} threeDNodes={view.threeDNodes} edges={edges} describe={view.describeThreeD}
    renderCard={view.renderThreeDCard} selectedIds={effectiveSelectedIds} onSelect={view.selectThreeDObject} onMove={view.moveThreeDObjects} creations={view.roomCreations}
    onOpenCreation={view.openRoomCreation} onPublishRoom={publishing.openPublishPanel} sessionInitiallyOpen={comparisonModelIds.length >= 2} onExit={lensState.leaveSurface}
  />;
}
