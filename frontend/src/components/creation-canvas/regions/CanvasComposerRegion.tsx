import { useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasActions } from '../canvasActionsContext';
import { useCanvasChat } from '../canvasChatContext';
import { CanvasPhoneActions } from '../chrome/CanvasPhoneActions';

/**
 * THE ONE composer, where it floats — bottom-centre over the board, where every chat product people already use puts it. A docked
 * prompt is not drawn here at all: it is a row inside the Brain panel, and rendering it in both places would mount the same live
 * composer twice. The phone's "+" sheet, which the composer opens, is drawn beside it. No props.
 */
export function CanvasComposerRegion() {
  const { surface, actionsOpen, closeActionsSheet, setObjectPicker, setNodePanel } = useCanvasBoardState();
  const { handlers } = useCanvasActions();
  const { promptInBrainPanel, composer } = useCanvasChat();
  return <>
    {!promptInBrainPanel && composer}
    <CanvasPhoneActions open={actionsOpen} surface={surface} handlers={handlers} onClose={closeActionsSheet} setObjectPicker={setObjectPicker} setNodePanel={setNodePanel} />
  </>;
}
