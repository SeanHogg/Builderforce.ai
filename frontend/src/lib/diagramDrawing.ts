import type { CanvasObjectData } from '@/domains/canvas/domain/canvasObject';

/** Draws a diagram object off screen and hands back its standalone SVG; null when its source cannot be drawn. */
export type DiagramDrawer = (data: CanvasObjectData) => Promise<string | null>;

const drawers = new Set<DiagramDrawer>();

/** The canvas on screen offers its drawer (`DiagramDrawingStage`) for as long as it is mounted. */
export function registerDiagramDrawer(draw: DiagramDrawer): () => void {
  drawers.add(draw);
  return () => { drawers.delete(draw); };
}

/**
 * The drawing of a diagram, from its source: a card need not be on screen, nor the board it lies on be mounted. Null with no
 * canvas to draw it in, so the caller reports that rather than saving an empty file.
 */
export function drawDiagram(data: CanvasObjectData): Promise<string | null> {
  const draw = [...drawers].at(-1);
  return draw ? draw(data) : Promise.resolve(null);
}
