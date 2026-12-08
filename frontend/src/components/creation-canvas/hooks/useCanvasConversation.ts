/**
 * The canvas session's conversation as the SHARED diagnostics builders read it (PRD 51): the same `messages` / `trace` /
 * `buildTriageReport` triple `useBrainConversation` returns, keyed by the canvas RunKey (`canvas:<sessionId>`) instead of a chat id.
 * The transcript is the session timeline (the canvas's own store); the trace and the triage report are the shared run store's.
 */
import { useCallback, useMemo } from 'react';
import { buildBrainTriageReport, getRunTrace, useRunSnapshot, type BrainMessage, type UseBrainConversation } from '@seanhogg/builderforce-brain-embedded';
import { canvasRunKey } from '../brainTurn/canvasRunKey';
import type { CanvasTimelineMessage } from '../canvasBoardTypes';

export type CanvasConversation = Pick<UseBrainConversation, 'messages' | 'trace' | 'buildTriageReport'>;

/** The timeline's rows as transcript messages: execution STEP rows are the trace's business, not the transcript's. */
export function timelineAsBrainMessages(timeline: readonly CanvasTimelineMessage[]): BrainMessage[] {
  return timeline
    .filter((row) => !row.metadata?.step)
    .map((row, index) => ({
      id: row.id ?? index + 1,
      role: row.messageRole,
      content: row.body,
      metadata: null,
      seq: index + 1,
      createdAt: row.createdAt,
    }));
}

export function useCanvasConversation(sessionId: string, timeline: readonly CanvasTimelineMessage[], model?: string): CanvasConversation {
  const runKey = canvasRunKey(sessionId);
  const snapshot = useRunSnapshot(runKey);
  const messages = useMemo(() => timelineAsBrainMessages(timeline), [timeline]);
  const buildTriageReport = useCallback(
    (agentLabel?: string, surface?: string) => buildBrainTriageReport({
      capturedAt: new Date().toISOString(),
      events: [...getRunTrace(runKey)],
      messages,
      agentLabel,
      surface,
      ...(model ? { configuredModel: model } : {}),
      ...(snapshot.error ? { error: snapshot.error } : {}),
    }),
    [runKey, messages, model, snapshot.error],
  );
  return { messages, trace: snapshot.trace, buildTriageReport };
}
