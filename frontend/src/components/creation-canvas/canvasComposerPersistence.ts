import { parseComposerCommandRow, type BrainMessage, type BrainPersistenceAdapter } from '@seanhogg/builderforce-brain-embedded';
import type { AppendTimeline } from '@/lib/canvasTurnPersistence';

/**
 * The chat id a board's commands are recorded under. A board has ONE transcript (its session timeline), so there is no chat
 * to create or choose; the shared command pipeline wants an id to carry, and this is it.
 */
export const CANVAS_COMMAND_CHAT_ID = 0;

/**
 * Where a `/` command's rows are kept on a board (the `persistence` the shared `useComposerCommands` and the web host write
 * through): the canvas SESSION TIMELINE, via the board's one write path (`appendTimeline`) — exactly as a canvas turn's rows are
 * (`canvasTurnPersistence`). The line the person typed is a `user` row and the host's reply an `assistant` row, each marked
 * `metadata.composerCommand` so every reader keeps them out of what a model reads (`canvasTranscriptForModel`) and the
 * transcript draws them as command rows (`canvasTimelineAsBrainMessages`).
 *
 * The row's `eventKey` is its timeline `clientMessageId`, so a row recorded twice is one row.
 */
export function canvasComposerPersistence(appendTimeline: AppendTimeline): Pick<BrainPersistenceAdapter, 'sendMessages'> {
  let seq = 0;
  return {
    async sendMessages(_chatId, rows): Promise<BrainMessage[]> {
      const saved: BrainMessage[] = [];
      for (const row of rows) {
        const mark = parseComposerCommandRow(row);
        // Only command rows are written here: the timeline's other rows belong to the turn's own persistence.
        if (!mark) throw new Error('The canvas records only composer command rows through this port.');
        seq += 1;
        appendTimeline(
          row.role === 'assistant' ? 'assistant' : 'user',
          row.content,
          { composerCommand: { kind: mark.kind, ...(mark.jobId ? { jobId: mark.jobId } : {}), ...(mark.reply !== undefined ? { reply: mark.reply } : {}) } },
          row.eventKey,
        );
        saved.push({ id: seq, role: row.role, content: row.content, metadata: row.metadata ?? null, seq, createdAt: new Date().toISOString() } as BrainMessage);
      }
      return saved;
    },
  };
}
