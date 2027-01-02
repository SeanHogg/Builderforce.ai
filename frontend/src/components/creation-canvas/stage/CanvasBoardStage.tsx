import { useEffect, useMemo, type DragEvent, type ReactNode } from 'react';
import { useCanvasFlowRefs, useCanvasSurfaceSlice } from '../canvasBoardSlices';
import { useCanvasActionGroup } from '../canvasActionsContext';
import { useCanvasChatPlacement } from '../canvasChatContext';
import { useSessionDockSlice } from '../chrome/canvasSessionSlices';
import type { BoardBox } from '@builderforce/knowledge-graph-view';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';
import { useWorldStage } from './worldStage';
import styles from '../CreationCanvas.module.css';

const onDragOver = (event: DragEvent<HTMLElement>) => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; };

/** What the board's box is told: its element, the pointer over it, and what is dropped on it. */
function useBoardBox(): BoardBox {
  const { flowWrapRef } = useCanvasFlowRefs();
  const { onCanvasPointerMove, onCanvasPointerLeave, onCanvasDragEnter, onCanvasDragLeave, onDrop } = useCanvasActionGroup('interaction');
  return useMemo(() => ({ ref: flowWrapRef, onPointerMove: onCanvasPointerMove, onPointerLeave: onCanvasPointerLeave, onDragEnter: onCanvasDragEnter, onDragLeave: onCanvasDragLeave, onDragOver, onDrop }),
    [flowWrapRef, onCanvasDragEnter, onCanvasDragLeave, onCanvasPointerLeave, onCanvasPointerMove, onDrop]);
}

/** The board's box: what is drawn over it, the board itself and every runtime that takes its centre. In a World its host draws, the host's own element is the box. */
export function CanvasBoardStage({ children }: { children: ReactNode }) {
  const setBox = useHostWorldPorts()?.setBox;
  const box = useBoardBox();
  useEffect(() => { setBox?.(box); }, [box, setBox]);
  useEffect(() => () => setBox?.(null), [setBox]);
  return setBox ? <>{children}</> : <OwnBox box={box}>{children}</OwnBox>;
}

/** The canvas's own box. Reads the surface, the pen and the Brain dock's edge itself. */
function OwnBox({ box, children }: { box: BoardBox; children: ReactNode }) {
  const { surface } = useCanvasSurfaceSlice();
  const onScreen = useBoardOnScreen();
  const stage = useWorldStage();
  // The shell's one World stands in this box and is drawn outside the board's tree: what it is told of the pointer comes back here.
  useEffect(() => {
    if (!stage || !onScreen) return undefined;
    const { ref: _element, ...heard } = box;
    return stage.setBox(heard);
  }, [box, onScreen, stage]);
  const { brainDock } = useSessionDockSlice();
  const { brainDockDrawn: brainOpen } = useCanvasChatPlacement();
  const { brainDockReserved } = useCanvasActionGroup('brain');
  /** The edge the Brain dock takes from the board, or `none`. */
  const brainSide = brainDockReserved > 0 ? brainDock.side : 'none';
  return <div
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
        {...box}>
    {children}
  </div>;
}
