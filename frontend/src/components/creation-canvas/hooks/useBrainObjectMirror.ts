/**
 * The Brain Object mirrors the live turn — messages, trace, and the run state that
 * drives its activity bar — so a working Brain reads as working on the board too,
 * not only inside the dock (which the user may have closed).
 *
 * The fields it writes are `BRAIN_MIRROR_FIELDS`; the history checkpoint ignores a
 * change confined to them, so the mirror never becomes an undo step. A re-render with
 * the same values leaves the nodes untouched (`applyBrainMirror`), and what is stored
 * and synced is the mirror as of the last SETTLED turn (`settledBrainMirror`).
 *
 * The board, the run and the timeline are all READ from their providers — it takes nothing.
 */
import { useEffect } from 'react';
import { applyBrainMirror, brainMirrorData } from '@/lib/canvasBrainMirror';
import { useCanvasBoard, useCanvasBoardState } from '../canvasBoardContext';
import { useCanvasSessionState } from '../chrome/canvasSessionContext';

export function useBrainObjectMirror(): void {
  const { setNodes } = useCanvasBoard();
  const { brainRunStartedAt, brainTrace, thinking } = useCanvasBoardState();
  const { timeline } = useCanvasSessionState();
  useEffect(() => {
    setNodes((current) => applyBrainMirror(current, (node) =>
      brainMirrorData({ timeline, trace: brainTrace, running: thinking, runStartedAt: brainRunStartedAt, priorAiResponse: node.data.aiResponse })));
  }, [brainRunStartedAt, brainTrace, setNodes, thinking, timeline]);
}
