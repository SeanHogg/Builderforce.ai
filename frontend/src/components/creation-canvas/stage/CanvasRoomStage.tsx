import { BrainSurfaceProvider } from '../brainSurfaceContext';
import { canvasNodeDimensions } from '../creationCanvasLayout';
import { Canvas3DView, CanvasRoomSurface } from '../canvasLazyPanels';
import { useCanvasGraph, useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasLensScope, useCanvasRoom } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useExitToBoard } from '../regions/useExitToBoard';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

/**
 * THE ROOM, with the session in it — board-scoped like `app` and `insights`. It reads the roster and live presence the board already
 * holds (no second answer to "who is here"), the projection's input and the Brain surface itself — nothing is forwarded. The room is
 * drawn small on the table and full size through `renderSession`, whose (X) and Escape minimise it. Its stations read the board
 * through `CanvasBoardBridgeProvider`, not props.
 */
export function CanvasRoomStage({ background = false }: { background?: boolean }) {
  const { sessionId, canEdit } = useCanvasSessionFacts();
  const { edges } = useCanvasGraph();
  const { title } = useCanvasViewSlice();
  const { comparisonModelIds } = useCanvasSurfaceSlice();
  const { livePresence, sendPresence } = useCanvasRoom();
  const { effectiveSelectedIds } = useCanvasLensScope();
  const view = useCanvasActionGroup('view');
  const brain = useCanvasActionGroup('brain');
  const { openPublishPanel } = useCanvasActionGroup('publishing');
  const exit = useExitToBoard();
  return <CanvasRoomSurface
              background={background}
              sessionId={sessionId}
              sessionTitle={title}
              members={brain.roomOccupants}
              speech={brain.roomSpeechBySeat}
              onSelectSpeech={brain.revealSpeechInChat}
              currentUserId={brain.rosterSelfId}
              live={livePresence}
              onPresence={sendPresence}
              sceneInput={view.roomSceneInput}
              // The faces are the board's own cards, and some of them read the Brain
              // surface — whose provider wraps the board, not the surfaces — so the
              // session brings the same one with it.
              renderSession={({ onMinimize, exitLabel }) => <BrainSurfaceProvider value={brain.brainSurface}><Canvas3DView
                nodes={view.threeDNodes}
                edges={edges}
                describe={view.describeThreeD}
                renderCard={view.renderThreeDCard}
                measure={canvasNodeDimensions}
                selectedIds={effectiveSelectedIds}
                onSelect={view.selectThreeDObject}
                onMove={canEdit ? view.moveThreeDObjects : undefined}
                onExit={onMinimize}
                exitLabel={exitLabel}
                initialDepthMode={view.roomSceneInput.depthMode}
              /></BrainSurfaceProvider>}
              creations={view.roomCreations}
              onOpenCreation={view.openRoomCreation}
              // A designed room goes on sale through the same publish panel as any card.
              {...(canEdit ? { onPublishRoom: openPublishPanel } : {})}
              // Two or more models are being compared, so the session opens at full size.
              sessionInitiallyOpen={comparisonModelIds.length >= 2}
              onExit={exit}
            />;
}
