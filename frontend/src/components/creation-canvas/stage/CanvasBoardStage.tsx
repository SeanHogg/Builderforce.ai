import type { ReactNode } from 'react';
import { useCanvasFlowRefs, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasChatPlacement } from '../canvasChatContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import styles from '../CreationCanvas.module.css';

/** The board's box: what is drawn over it, the board itself and every runtime that takes its centre. Reads its pointer and drop handlers, the surface, the pen and the Brain dock's edge itself. */
export function CanvasBoardStage({ children }: { children: ReactNode }) {
  const { flowWrapRef } = useCanvasFlowRefs();
  const { surface } = useCanvasSurfaceSlice();
  const { brainDock } = useSessionDockSlice();
  const { brainDockDrawn: brainOpen } = useCanvasChatPlacement();
  const { brainDockReserved } = useCanvasActionGroup('brain');
  const { onCanvasPointerMove: onPointerMove, onCanvasPointerLeave: onPointerLeave, onCanvasDragEnter: onDragEnter, onCanvasDragLeave: onDragLeave, onDrop } = useCanvasActionGroup('interaction');
  /** The edge the Brain dock takes from the board, or `none`. */
  const brainSide = brainDockReserved > 0 ? brainDock.side : 'none';
  return <div
        ref={flowWrapRef}
        className={styles.flowWrap}
        data-tour="creation-board"
        data-brain-side={brainSide}
        // A phone renders the DOCKED placement as one bottom sheet, so what the board
        // loses there is the bottom edge — not a side. The phone layout moves the
        // board controls off that edge from this, not from the side.
        //
        // It is the SAME condition that decides whether the dock is drawn at all
        // (`brainDockDrawn`), which it was not before: a surface that IS the conversation
        // stands the dock down, and the attribute still claimed the edge — so on a phone
        // the board's rail moved up to `top:56px` to clear a sheet that was not there,
        // and landed on the conversation's own header.
        data-brain-open={brainOpen ? 'true' : 'false'}
        // The active surface, published to the stylesheet.
        data-view={surface}
        onPointerMove={onPointerMove} onPointerLeave={onPointerLeave} onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; }} onDrop={onDrop}>
    {children}
  </div>;
}
