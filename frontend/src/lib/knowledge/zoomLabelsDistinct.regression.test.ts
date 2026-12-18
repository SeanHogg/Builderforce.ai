import { describe, expect, it } from 'vitest';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS } from '@builderforce/knowledge-graph-view';
import en from '@/i18n/messages/en.json';

/**
 * The Board now opens in the World's object panel, so the World's 3D camera column (its stage's zoom buttons) and the board's
 * own view controls (the ••• sheet's Zoom in / Zoom out) are on screen together. They move different things — the 3D camera,
 * the React Flow viewport — so they must not share an accessible name: two "Zoom in" buttons left a screen reader, and every
 * `getByRole('button', { name: 'Zoom in' })`, unable to tell which one was meant.
 */
describe('regression: the 3D view\'s zoom buttons and the board\'s are named apart', () => {
  it('regression: the 3D stage\'s zoom labels differ from the board view controls\' (English catalog and package defaults)', () => {
    const board = en.creationCanvas as unknown as { zoomIn: string; zoomOut: string };
    const stage = en.knowledgeGraph as unknown as { zoomIn: string; zoomOut: string };
    expect(stage.zoomIn).not.toBe(board.zoomIn);
    expect(stage.zoomOut).not.toBe(board.zoomOut);
    expect(DEFAULT_KNOWLEDGE_GRAPH_LABELS.zoomIn).toBe(stage.zoomIn);
    expect(DEFAULT_KNOWLEDGE_GRAPH_LABELS.zoomOut).toBe(stage.zoomOut);
  });
});
