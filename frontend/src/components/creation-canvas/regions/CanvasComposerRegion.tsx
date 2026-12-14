import { useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasChatComposer, useCanvasChatPlacement } from '../canvasChatContext';
import { CanvasPhoneActions } from '../chrome/CanvasPhoneActions';

/**
 * THE ONE composer, where it floats — bottom-centre over the board, where every chat product people already use puts it. A docked
 * prompt is not drawn here at all: it is a row inside the Brain panel, and rendering it in both places would mount the same live
 * composer twice. The phone's "+" sheet, which the composer opens, is drawn beside it. No props.
 */
export function CanvasComposerRegion() {
  const { surface } = useCanvasSurfaceSlice();
  const { promptInBrainPanel } = useCanvasChatPlacement();
  const { composer } = useCanvasChatComposer();
  return <>{!promptInBrainPanel && surface !== 'knowledge' && composer}<CanvasPhoneActions /></>;
}
