/**
 * Where a thumb on a Canvas reply is FILED - the `hostRatingPersistence` the Canvas's `useBrainConversation` is handed, so the Canvas
 * rates through the SAME `rateMessage` every chat surface does.
 *
 * The Canvas has no Brain chat and so no brain-message id: the press names the transcript row's position (`message.id`), which is
 * only used to FIND the row in the current transcript. What is filed is keyed on the row's stable `clientMessageId` (carried in its
 * metadata, `canvasRowMetadata`), against the model and tool the row was stamped with at append time - so a press survives an
 * insert or a reorder and a reloaded board's reply stays attributable rather than anonymous.
 */
import type { BrainMessage, BrainPersistenceAdapter } from '@seanhogg/builderforce-brain-embedded';
import { llmApi } from '@/lib/builderforceApi';
import { recordedFailure } from '@/lib/reportError';
import { canvasRowMetadata } from './canvasConversationMessages';

export interface CanvasRatingPersistenceDeps {
  sessionId: string;
  evermindProjectId: number | null;
  /** The transcript as it is NOW (read at press time, so the lookup never goes stale). */
  messages: () => readonly BrainMessage[];
  /** The row's thumb was filed (or cleared): the host re-lights it from the transcript. */
  onFiled: (clientMessageId: string, feedback: 'up' | 'down' | null) => void;
}

export function canvasRatingPersistence({ sessionId, evermindProjectId, messages, onFiled }: CanvasRatingPersistenceDeps): Pick<BrainPersistenceAdapter, 'setMessageFeedback'> {
  return {
    async setMessageFeedback(messageId, feedback) {
      const row = canvasRowMetadata(messages().find((message) => message.id === messageId));
      // A reply that predates provenance has no model to file against: no rating rather than a guess.
      if (!row?.ratedModel) return { ok: false };
      const result = await llmApi.rateAction({
        surface: 'canvas',
        subjectKind: 'turn',
        subjectRef: `canvas:${sessionId}:${row.clientMessageId}`,
        resolvedModel: row.ratedModel,
        // The LAST tool of the turn is the one the reply is reporting on, so it is the one the verdict is about.
        toolName: row.ratedTools?.[row.ratedTools.length - 1] ?? null,
        projectId: evermindProjectId,
        rating: feedback === 'up' ? 1 : feedback === 'down' ? -1 : 0,
      }).catch((error: unknown) => {
        // Recorded, then handed to the conversation (`useConversationRatings`), which reverts the thumb and reports it.
        recordedFailure('Filing a canvas rating', undefined)(error);
        throw error;
      });
      // The transcript re-lights the thumb only once it was really filed; a refused filing leaves it as it was.
      if (result.ok) onFiled(row.clientMessageId, feedback);
      return result;
    },
  };
}
