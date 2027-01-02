import { useMemo } from 'react';
import { judgeModelFile, refusalText } from '@builderforce/knowledge-graph-view';
import type { ModelFileJudge } from '@/domains/canvas/application/importModelObject';
import { useWebRoomLabels } from './useWebRoomLabels';

/** A 3D file dropped on the canvas is opened, limited and refused as the Room designer's import does it, in the same words. */
export function useModelFileJudge(): ModelFileJudge {
  const labels = useWebRoomLabels();
  return useMemo(() => ({ judge: judgeModelFile, problem: (error) => refusalText(error, labels) }), [labels]);
}
