/** Arranging the whole board, framed afterwards by whichever camera is on show. */
import { useCallback } from 'react';
import { useCanvasCleanLayout } from '@/components/canvas/CanvasCommands';
import { useCanvasFlowRefs, useCanvasGraph } from '../canvasBoardSlices';

export function useCanvasArrange(): () => void {
  const { setNodes, edges } = useCanvasGraph();
  const { flowRef, flowWrapRef, worldCameraRef } = useCanvasFlowRefs();
  // It frames the flat board itself, in the measure it laid the board out with.
  const arrange = useCanvasCleanLayout({ boardRef: flowWrapRef, instanceRef: flowRef, setNodes, edges, padding: .16, maxZoom: .9 });
  return useCallback(() => {
    arrange();
    // After the new positions have landed, or the World frames the old ones.
    window.setTimeout(() => { worldCameraRef.current?.fit(); }, 0);
  }, [arrange, worldCameraRef]);
}
