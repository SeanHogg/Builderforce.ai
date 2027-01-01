/**
 * The canvas session timeline as the shared conversation's transcript (PRD 51): the rows `useBrainConversation` is handed as
 * its `hostTranscript`, so the web chat, the VS Code panel and the Canvas read ONE message shape.
 *
 * - A turn's execution STEP row (`metadata.step`, saved by the shared run beside the replies) becomes the shared durable
 *   step message, which the one timeline draws inside the turn's collapsed executions group - and hides with the
 *   "Show execution steps" preference like every other step.
 * - A failed turn is an error step, so every surface draws it as the error card, never as a "Brain" reply bubble.
 * - A `/` command's row (`metadata.composerCommand`: the typed line, the host's reply) keeps the shared command-row
 *   metadata, so the one transcript draws it as a command row and every action skips it.
 * - Every other row is a message; a reply keeps who authored it.
 *
 * A row's id is its position (`index + 1`), which a reveal names - but a RATING is never keyed on it: every row's metadata carries its
 * stable `clientMessageId` (plus the model and tools a reply was served by, and this viewer's `feedback` on it), so a thumb survives an
 * insert or a reorder and is filed against the row it was pressed on (`canvasRatingPersistence`).
 */
import { composerCommandMetadata, STEP_MESSAGE_ROLE, stepRow, type BrainMessage } from '@seanhogg/builderforce-brain-embedded';
import { recordedFailure } from '@/lib/reportError';
import type { CanvasTimelineMessage } from './canvasBoardTypes';

export const CANVAS_TURN_ERROR_LABEL = 'canvas.turn';

/** What a canvas reply's transcript metadata carries for filing and re-lighting a rating. */
export interface CanvasRowMetadata {
  clientMessageId: string;
  ratedModel?: string;
  ratedTools?: string[];
  feedback?: 'up' | 'down';
}

/** Reads a canvas row's rating metadata back off a transcript message; null for a row that carries none. */
export function canvasRowMetadata(message: Pick<BrainMessage, 'metadata'> | undefined): CanvasRowMetadata | null {
  if (!message?.metadata) return null;
  try {
    const parsed = JSON.parse(message.metadata) as Partial<CanvasRowMetadata>;
    return typeof parsed.clientMessageId === 'string' ? (parsed as CanvasRowMetadata) : null;
  } catch (error) {
    return recordedFailure("Reading a canvas transcript row's metadata", null)(error);
  }
}

/** This viewer's thumb per row, by the row's stable `clientMessageId`. */
export type CanvasRowFeedback = Readonly<Record<string, 'up' | 'down'>>;

/** The viewer's translator over the WHOLE catalog (a dotted key, as `metadata.i18n.key` is). */
export type CanvasRowTranslate = (key: string, params?: Record<string, string | number>) => string;

export function canvasTimelineAsBrainMessages(timeline: readonly CanvasTimelineMessage[], feedback: CanvasRowFeedback = {}, translate?: CanvasRowTranslate): BrainMessage[] {
  return timeline.map((message, index) => {
    const base = { id: index + 1, seq: index + 1, createdAt: message.createdAt };
    const step = message.metadata?.step;
    if (step) return { ...base, role: STEP_MESSAGE_ROLE, content: message.body, metadata: JSON.stringify(step) };
    if (message.metadata?.error) {
      return { ...base, ...stepRow({ category: 'error', label: CANVAS_TURN_ERROR_LABEL, result: message.body, isError: true, ts: message.createdAt }) };
    }
    // A `/` command's row (the typed line, the host's reply): drawn by the command rows, never rated or sent to a model.
    const command = message.metadata?.composerCommand;
    if (command) return { ...base, role: message.messageRole, content: message.body, metadata: composerCommandMetadata(command) };
    const thumb = feedback[message.clientMessageId];
    // A row the platform worded (the cloud workforce's chat) is read in THIS viewer's language; the body is only its key.
    const worded = message.metadata?.i18n && translate ? translate(message.metadata.i18n.key, message.metadata.i18n.params) : message.body;
    return {
      ...base,
      role: message.messageRole,
      content: worded,
      metadata: JSON.stringify({
        ...(message.metadata?.authoredBy ? { authoredBy: message.metadata.authoredBy } : {}),
        clientMessageId: message.clientMessageId,
        ...(message.metadata?.model ? { ratedModel: message.metadata.model } : {}),
        ...(message.metadata?.tools?.length ? { ratedTools: message.metadata.tools } : {}),
        ...(thumb ? { feedback: thumb } : {}),
      }),
    };
  });
}
