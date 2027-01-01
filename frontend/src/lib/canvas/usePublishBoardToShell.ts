import { useEffect, useMemo } from 'react';
import { assessmentGate, liveAssessmentMode, type AssessmentGate } from '@/lib/academic/assessment';
import { canvasProjectId, canvasProjectNodes } from '@/lib/canvasProjectRef';
import { useHostsRuns } from '@/lib/sessionAgents/tabRuns';
import { useClock } from '@/lib/useClock';
import type { CreationNodeData } from '@/components/creation-canvas/types';
import { useOptionalActiveCanvas } from './ActiveCanvasContext';

/**
 * How often the board re-asks which assessments are live. A release time or a
 * deadline passes without anyone editing the board, and a closed-book exam that
 * only locks the assistant on the next edit has already been sat with it.
 */
const ASSESSMENT_CLOCK_MS = 30_000;

/**
 * WHAT A BOARD TELLS THE SHELL about itself, published from one place.
 *
 *   • the canonical projects it references — read by the stage to decide whether
 *     to show "viewing a canvas outside the current project" after a scope change,
 *     per `canvasScopePolicy`;
 *   • the strictest assessment being SAT on it right now — read by every composer
 *     in the shell through `useAssistantGate`, so a closed-book exam closes the
 *     floating Brain as well as the canvas prompt;
 *   • whether a Brain turn is in flight on it, or it hosts an agent's run — read by the leave guard, and by the stage's
 *     retention bound (`boardRetention.ts`), which never releases a board that still works.
 *
 * Returns the board's OWN gate too, for the turns the board starts without a
 * composer (per-object actions, replays), which must refuse exactly as the
 * composer does.
 */
export function usePublishBoardToShell(
  sessionId: string,
  nodes: readonly { id: string; data: CreationNodeData }[],
  busy: boolean,
): AssessmentGate {
  const activeCanvas = useOptionalActiveCanvas();
  const publishProjectIds = activeCanvas?.publishProjectIds;
  const publishAssessmentMode = activeCanvas?.publishAssessmentMode;
  const publishBusy = activeCanvas?.publishBusy;

  // Said by the board, so the shell's own modules carry nothing of the agents' runs.
  const hostsRuns = useHostsRuns(sessionId);
  const working = busy || hostsRuns;
  useEffect(() => {
    publishBusy?.(sessionId, working);
  }, [publishBusy, sessionId, working]);

  const boardProjectIds = useMemo(
    () => [...new Set(canvasProjectNodes(nodes).flatMap((node) => { const id = canvasProjectId(node.data); return id == null ? [] : [id]; }))],
    [nodes],
  );
  useEffect(() => {
    publishProjectIds?.(sessionId, boardProjectIds);
  }, [boardProjectIds, publishProjectIds, sessionId]);

  const now = useClock(ASSESSMENT_CLOCK_MS);
  const mode = useMemo(
    () => liveAssessmentMode(nodes.map((node) => node.data as unknown as Record<string, unknown>), now),
    [nodes, now],
  );
  useEffect(() => {
    publishAssessmentMode?.(sessionId, mode);
  }, [mode, publishAssessmentMode, sessionId]);

  return useMemo(() => assessmentGate(mode), [mode]);
}
