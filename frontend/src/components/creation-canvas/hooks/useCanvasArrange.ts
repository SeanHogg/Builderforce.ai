/** Arranging the whole board for the shape of the screen, then showing all of it. */
import { useCallback } from 'react';
import { canvasLayoutOrientation, cleanCanvasLayout } from '@/components/canvas/commands/cleanCanvasLayout';
import { useBoardCamera } from '../boardCamera';
import { useCanvasFlowRefs, useCanvasGraph } from '../canvasBoardSlices';

export function useCanvasArrange(): () => void {
  const { setNodes, edges } = useCanvasGraph();
  const { flowWrapRef, layoutViewportRef } = useCanvasFlowRefs();
  const camera = useBoardCamera();
  return useCallback(() => {
    const box = flowWrapRef.current?.getBoundingClientRect();
    const orientation = canvasLayoutOrientation(box?.width ?? window.innerWidth, box?.height ?? window.innerHeight);
    const { width } = layoutViewportRef.current();
    setNodes((current) => cleanCanvasLayout(current, edges, orientation, width));
    // After the new positions have landed, or the World frames the old ones.
    window.setTimeout(() => { camera()?.fit(); }, 0);
  }, [camera, edges, flowWrapRef, layoutViewportRef, setNodes]);
}
