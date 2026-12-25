import type { SlideDeck } from '@seanhogg/builderforce-brain-embedded';
import { localCreationSnapshotFrom } from '@/domains/canvas/domain/boardSnapshot';
import { createLocalStarterBoard, readLocalCreationSession, reportStudioFailure } from '@/lib/pendingWork';
import { exportPptx } from '@/lib/exportApi';
import { canvasSessionPath } from './canvasHost';

/** A chat without an open board uses the local starter path, including guests. */
export async function deliverSlides({ title, markdown }: SlideDeck): Promise<string> {
  const boardId = createLocalStarterBoard(localCreationSnapshotFrom(null, {
    title, edges: [],
    nodes: [{
      id: crypto.randomUUID(), type: 'creation', position: { x: 120, y: 140 },
      data: { kind: 'slides', title, markdown },
    }],
  }));
  if (!await readLocalCreationSession(boardId)) throw new Error('slides.board.write');
  try {
    await exportPptx(markdown, title);
  } catch (error) {
    // Keep the editable deck reachable even if Office rendering is offline.
    reportStudioFailure('slides.pptx', error);
  }
  return '[' + title.replace(/[\[\]\\]/g, '') + '](' + canvasSessionPath(boardId) + ')';
}
