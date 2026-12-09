/**
 * The Brain Object mirrors the live turn — messages, trace, and the run state that
 * drives its activity bar — so a working Brain reads as working on the board too,
 * not only inside the dock (which the user may have closed).
 *
 * The fields it writes are `BRAIN_MIRROR_FIELDS`; the history checkpoint ignores a
 * change confined to them, so the mirror never becomes an undo step. A re-render with
 * the same values leaves the nodes untouched (`applyBrainMirror`), and what is stored
 * and synced is the mirror as of the last SETTLED turn (`settledBrainMirror`).
 */
import { type Dispatch, type SetStateAction, useEffect } from 'react';
import type { BrainTraceEvent } from '@seanhogg/builderforce-brain-embedded';
import { applyBrainMirror, brainMirrorData } from '@/lib/canvasBrainMirror';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import type { CanvasTimelineMessage } from '../canvasBoardTypes';

export interface UseBrainObjectMirrorDeps {
  brainRunStartedAt: number | null;
  brainTrace: BrainTraceEvent[];
  setNodes: Dispatch<SetStateAction<CanvasObject[]>>;
  thinking: boolean;
  timeline: CanvasTimelineMessage[];
}

export function useBrainObjectMirror({ brainRunStartedAt, brainTrace, setNodes, thinking, timeline }: UseBrainObjectMirrorDeps): void {
  useEffect(() => {
    setNodes((current) => applyBrainMirror(current, (node) =>
      brainMirrorData({ timeline, trace: brainTrace, running: thinking, runStartedAt: brainRunStartedAt, priorAiResponse: node.data.aiResponse })));
  }, [brainRunStartedAt, brainTrace, setNodes, thinking, timeline]);
}
