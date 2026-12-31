/**
 * The Canvas's Brain conversation wiring, read in ONE place: the shared failover wiring (the web chat's own - the policy, the
 * hand-off selector, the window sources and the published failover context), and the conversation itself - the SAME
 * `useBrainConversation` every chat surface runs, keyed `canvas:<sessionId>`, over the session timeline as its transcript.
 *
 * A thumb on a reply goes through that conversation's shared `rateMessage`, filed by the canvas rating adapter
 * (`canvasRatingPersistence`) against the row's stable `clientMessageId` - never its position.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLatestRef } from './useLatestRef';
import { useTranslations } from 'next-intl';
import { useBrainConversation, type FailoverSettings } from '@seanhogg/builderforce-brain-embedded';
import { buildWebFailover } from '@/lib/brain/failoverControl';
import { useRatingFailureLabel } from '@/lib/brain/hooks/useRatingFailureLabel';
import type { ChatModelSelection } from '@/components/ChatInput';
import { useBrainFailoverWiring } from '@/lib/brain/hooks/useBrainFailoverWiring';
import { diagnosticsModelSurface } from '@/lib/brain/failoverSurface';
import { canvasRunKey } from '../brainTurn/canvasRunKey';
import type { CanvasTimelineMessage } from '../canvasBoardTypes';
import { canvasTimelineAsBrainMessages } from '../canvasConversationMessages';
import { canvasRatingPersistence } from '../canvasRatingPersistence';

export interface UseCanvasBrainConversationDeps {
  sessionId: string;
  timeline: readonly CanvasTimelineMessage[];
  modelSelection: ChatModelSelection;
  /** The person's failover preference (`useBrainAccountPreferences().failover`). */
  failover: FailoverSettings;
  /** Saves the failover preference (`useBrainAccountPreferences().setFailover`). */
  setFailover: (next: FailoverSettings) => void;
  /** The board's toast (`useCanvasNotice().setNotice`): where a thumb that could not be saved is told, never the run's error banner. */
  notify: (text: string) => void;
  evermindProjectId: number | null;
}

export function useCanvasBrainConversation({ sessionId, timeline, modelSelection, failover, setFailover, notify, evermindProjectId }: UseCanvasBrainConversationDeps) {
  const { llmModels, failoverPolicy, pickFallbackModel, windowSources } = useBrainFailoverWiring(modelSelection, failover);
  // PRD 51 D3: the SAME failover control the web chat mounts in its Agents tab (`BrainComposer`), bound to the same preference.
  const tBrain = useTranslations('brain');
  const ratingFailureLabel = useRatingFailureLabel();
  const failoverControl = useMemo(() => buildWebFailover(failover, setFailover, (key) => tBrain(key as never)), [failover, setFailover, tBrain]);
  const modelSurface = useMemo(() => diagnosticsModelSurface(llmModels), [llmModels]);

  // This viewer's thumbs, by the row's stable key: written when a press is filed, read back into the transcript's metadata so
  // the shared conversation re-lights them whenever its rows change.
  const [feedback, setFeedback] = useState<Record<string, 'up' | 'down'>>({});
  const onFiled = useCallback((clientMessageId: string, thumb: 'up' | 'down' | null) => {
    setFeedback((current) => {
      const next = { ...current };
      if (thumb) next[clientMessageId] = thumb;
      else delete next[clientMessageId];
      return next;
    });
  }, []);
  // Rows the platform worded (`metadata.i18n`) are read through the whole catalog, in this viewer's language.
  const tAll = useTranslations();
  const translateRow = useCallback((key: string, params?: Record<string, string | number>) => tAll(key as never, params as never), [tAll]);
  const transcript = useMemo(() => canvasTimelineAsBrainMessages(timeline, feedback, translateRow), [timeline, feedback, translateRow]);
  // The transcript as it is when a thumb is pressed (the adapter looks the row up in it).
  const latestTranscript = useLatestRef(transcript);
  const hostRatingPersistence = useMemo(
    () => canvasRatingPersistence({ sessionId, evermindProjectId, messages: () => latestTranscript.current, onFiled }),
    [evermindProjectId, latestTranscript, onFiled, sessionId],
  );

  const conversation = useBrainConversation({
    entryPoint: 'canvas',
    chatId: canvasRunKey(sessionId),
    hostTranscript: transcript,
    hostRatingPersistence,
    ratingFailureLabel,
    ...(modelSelection.mode === 'model' ? { model: modelSelection.model } : {}),
  });
  // A rating that could not be saved goes to the board's toast and is cleared: the conversation's notice is a hand-off, not a banner here.
  const { ratingNotice, clearRatingNotice } = conversation;
  useEffect(() => {
    if (!ratingNotice) return;
    notify(ratingNotice);
    clearRatingNotice();
  }, [ratingNotice, clearRatingNotice, notify]);
  return { conversation, modelSurface, failoverPolicy, failoverControl, pickFallbackModel, windowSources };
}
