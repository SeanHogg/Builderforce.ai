import { useCanvasBoard, useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasRuntime } from '../canvasRuntimeContext';
import { useCanvasActions } from '../canvasActionsContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { CanvasAppSurface } from '../CanvasAppSurface';
import { CanvasObjectPanel } from '../stage/CanvasObjectPanel';
import { useExitToBoard } from './useExitToBoard';

/**
 * OBJECT MODE: the session read as ONE application, opened in the left panel over the world. Board-scoped, so it takes the nodes
 * rather than a single object: `backend/server.js`, `frontend/index.html` and the page they render are three cards and one
 * artifact, and there is no card to enter it from. The panel keeps its own full-screen and open-in-new-tab controls; the app
 * stays mounted behind it so a site keeps running when closed. No props: it reads the board, the session app and the actions.
 */
export function CanvasObjectPanelRegion() {
  const { persistence } = useCanvasSessionFacts();
  const { nodes } = useCanvasBoard();
  const { surface, setSurface, title } = useCanvasBoardState();
  const { sessionApp, entryApp, cardsEditable } = useCanvasRuntime();
  const { intake } = useCanvasActions();
  const exitToBoard = useExitToBoard();
  return (
    <CanvasObjectPanel open={surface === 'app'} onClose={exitToBoard} title={sessionApp.app?.title ?? title} setSurface={setSurface}>
      <CanvasAppSurface
        nodes={nodes}
        session={sessionApp}
        persistence={persistence}
        sessionTitle={title}
        entryAppPending={entryApp.pending}
        onStartProject={cardsEditable ? (kind, projectTitle) => setSurface('timeline', intake.appendAtCenter(kind, { title: projectTitle }).id, 'app') : undefined}
      />
    </CanvasObjectPanel>
  );
}
