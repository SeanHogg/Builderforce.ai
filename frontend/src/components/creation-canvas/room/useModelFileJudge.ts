import { useMemo } from 'react';
import { judgeModelFile, refusalText } from '@builderforce/knowledge-graph-view';
import type { ModelFileJudge } from '@/domains/canvas/application/importModelObject';
import { useRoomWords, webRoomLabels } from './useWebRoomLabels';

/** A 3D file dropped on the canvas is opened, limited and refused as the Room designer's import does it, in the same words. */
export function useModelFileJudge(): ModelFileJudge {
  const t = useRoomWords();
  // Every canvas has this, and few are ever refused a file: the words are looked up for a refusal, not with the canvas.
  return useMemo(() => ({ judge: judgeModelFile, problem: (error) => refusalText(error, webRoomLabels(t)) }), [t]);
}
