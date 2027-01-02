import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasChatComposer, useCanvasChatPlacement } from '../canvasChatContext';
import { CanvasPhoneActions } from '../chrome/CanvasPhoneActions';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';

/**
 * THE ONE composer, where it floats — bottom-centre over the board, where every chat product people already use puts it: over the
 * World a slim row (`CanvasComposer`). A docked prompt is not drawn here at all: it is a row inside the Brain panel, and rendering it
 * in both places would mount the same live composer twice. Nor over the World a host draws, which has its own. The phone's "+" sheet,
 * which the composer opens, is drawn beside it. No props.
 */
export function CanvasComposerRegion() {
  const { surface } = useCanvasSurfaceSlice();
  const inHostWorld = useHostWorldPorts() !== null;
  const { promptInBrainPanel } = useCanvasChatPlacement();
  const { composer } = useCanvasChatComposer();
  return <>{!promptInBrainPanel && !(inHostWorld && surface === 'knowledge') && composer}<CanvasPhoneActions /></>;
}
