import { givenBoardName } from '@builderforce/creation-canvas-contract';
import { useCanvasGraph, useCanvasSurfaceSlice, useCanvasViewSlice } from '../canvasBoardSlices';
import { useCanvasLensScope, useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';
import { CanvasAppSurface } from '../CanvasAppSurface';
import { ObjectKeepAlive } from '../stage/ObjectKeepAlive';
import { useExitToBoard } from './useExitToBoard';

/**
 * OBJECT MODE: the session read as ONE application, opened in the World's left panel over the world. Board-scoped, so it takes
 * the nodes rather than a single object: `backend/server.js`, `frontend/index.html` and the page they render are three cards
 * and one artifact, and there is no card to enter it from. The World's shared `ObjectPanel` draws the panel and hands its page
 * frame back as `slot`; the app stays mounted here, laid over that frame, so a site keeps running when closed. It reads the
 * board, the session app and the actions; its one prop is the frame.
 */
export function CanvasObjectPanelRegion({ slot = null }: { slot?: HTMLElement | null } = {}) {
  const { persistence } = useCanvasSessionFacts();
  const { nodes } = useCanvasGraph();
  const { surface, setSurface } = useCanvasSurfaceSlice();
  const { title } = useCanvasViewSlice();
  const { sessionApp, entryApp } = useCanvasLensScope();
  const { cardsEditable } = useCanvasSync();
  const intake = useCanvasActionGroup('intake');
  const exitToBoard = useExitToBoard();
  return (
    <ObjectKeepAlive open={surface === 'app'} slot={slot} onClose={exitToBoard}>
      <CanvasAppSurface
        nodes={nodes}
        session={sessionApp}
        persistence={persistence}
        // Without a name of its own, the session's app goes by the app's default.
        sessionTitle={givenBoardName(title) ?? ''}
        entryAppPending={entryApp.pending}
        onStartProject={cardsEditable ? (kind, projectTitle) => setSurface('timeline', intake.appendAtCenter(kind, { title: projectTitle }).id, 'app') : undefined}
      />
    </ObjectKeepAlive>
  );
}
