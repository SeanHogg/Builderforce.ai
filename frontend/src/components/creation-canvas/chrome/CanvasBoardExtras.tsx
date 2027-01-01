import { CanvasHostActions } from '../CanvasHostActions';
import { useCanvasSelection } from '../canvasBoardSlices';
import { useCanvasSync } from '../canvasRuntimeContext';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasSessionFacts } from './canvasSessionContext';

/**
 * The commands a board has only sometimes: an editor host's captures. The web
 * has no editor host, so there the captures draw nothing. In the command bar of a surface drawn on its own, and in the World's Tools.
 */
export function CanvasBoardExtras() {
  const { notify, canEdit } = useCanvasSessionFacts();
  const { selectedNode } = useCanvasSelection();
  const { lockBlocked } = useCanvasSync();
  const { addHostCapture } = useCanvasActionGroup('intake');
  return <CanvasHostActions selectedNode={selectedNode ?? null} disabled={!canEdit || lockBlocked} onCapture={addHostCapture} onError={notify} />;
}
