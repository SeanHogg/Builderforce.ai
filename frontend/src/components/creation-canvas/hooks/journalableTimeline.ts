import { isCommandTimelineRow } from '@/lib/canvasCommandRows';
import type { CanvasTimelineMessage } from '../canvasBoardTypes';

/**
 * The transcript rows a board may JOURNAL (and so push to the server).
 *
 * The server takes a transcript row from an editor or above only (`importSyncedCanvasTimeline`: a viewer's push is the permanent
 * refusal `canvas_board_forbidden`, dead-lettered — never retried, but shown as a dead letter in the sync indicator). A `/` command
 * row is the person talking to the HOST (`/help`, a refused `/starter-kit`), so for a person who cannot write it stays LOCAL ONLY:
 * it is in this tab's transcript, and nowhere else. Everything else is kept as before.
 */
export function journalableTimeline(timeline: readonly CanvasTimelineMessage[], canEdit: boolean): readonly CanvasTimelineMessage[] {
  return canEdit ? timeline : timeline.filter((message) => !isCommandTimelineRow(message));
}
