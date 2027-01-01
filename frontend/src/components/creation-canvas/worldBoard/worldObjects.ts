/** A board's objects and connections as the World stands them on its ground. Pure: one node in, one placement out. */

import type { Edge } from '@xyflow/react';
import { GROUND_PER_PX, boardRectToGround, type AgentWorldLandmark, type GroundRect, type GroundStroke, type WorldObjectEdge, type WorldObjectPlacement } from '@builderforce/knowledge-graph-view';
import { canvasStrokes, HIGHLIGHTER_OPACITY, HIGHLIGHTER_WIDTH_FACTOR, strokeRect, type CanvasStroke } from '@/lib/canvasDrawing';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { isMultiOutletKind, stepOutlets } from '@/domains/workflow/domain/stepOutlets';
import { stepConfigOf, stepKindOf } from '@/domains/workflow/domain/flowStepObject';
import { canvasNodeDimensions, canvasPlacementUnlocked } from '../creationCanvasLayout';
import type { CreationFlowNode } from '../CreationNode';

/** The smallest card the board's own resizer makes, px. */
export const LEAST_CARD = { width: 240, height: 130 } as const;
/** An ellipse is drawn on the ground as this many straight pieces. */
const ELLIPSE_PIECES = 32;

/** How the critical path is drawn on the board (`useCanvasRenderedBoard`): at least this heavy. */
const STRONG_EDGE_PX = 3;

/** What a place becomes when its object is not a card on the ground. */
export interface GroundObject { object: WorldObjectPlacement; landmark?: AgentWorldLandmark }

export function groundRectOf(node: CreationFlowNode): GroundRect {
  return boardRectToGround({ ...node.position, ...canvasNodeDimensions(node) });
}

/** The points a stroke is drawn through, board px from the drawing's corner. A text mark has no line. */
function strokeLine(stroke: CanvasStroke): readonly { x: number; y: number }[] {
  if (stroke.tool === 'text') return [];
  if (stroke.tool !== 'rect' && stroke.tool !== 'ellipse') return stroke.points;
  const { x, y, width, height } = strokeRect(stroke);
  if (stroke.tool === 'rect') return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }, { x, y }];
  return Array.from({ length: ELLIPSE_PIECES + 1 }, (_, piece) => {
    const turn = (piece / ELLIPSE_PIECES) * Math.PI * 2;
    return { x: x + (width / 2) * (1 + Math.cos(turn)), y: y + (height / 2) * (1 + Math.sin(turn)) };
  });
}

/** The width (px) and opacity a pen of this tool draws with. */
export function inkOf(pen: { tool: string; width: number }): { width: number; opacity: number } {
  return pen.tool === 'highlighter' ? { width: pen.width * HIGHLIGHTER_WIDTH_FACTOR, opacity: HIGHLIGHTER_OPACITY } : { width: pen.width, opacity: 1 };
}

function inkStrokes(node: CreationFlowNode, colourOf: (colour: string) => string): GroundStroke[] {
  const size = canvasNodeDimensions(node);
  return canvasStrokes(node.data).flatMap((stroke) => {
    const line = strokeLine(stroke);
    if (line.length < 2) return [];
    const { width, opacity } = inkOf({ tool: stroke.tool, width: stroke.strokeWidth });
    return [{
      points: line.map((point) => ({ x: (point.x - size.width / 2) * GROUND_PER_PX, z: (point.y - size.height / 2) * GROUND_PER_PX })),
      colour: colourOf(stroke.stroke), width: width * GROUND_PER_PX, opacity,
    }];
  });
}

/** The named ways out of a step that decides; null for every other object, which has one. */
export function stepOutletsOf(node: CreationFlowNode): { id: string; name: string }[] | null {
  if (node.data.kind !== 'flowStep' || !isMultiOutletKind(stepKindOf(node.data))) return null;
  return stepOutlets(stepKindOf(node.data), stepConfigOf(node.data)).map(({ id, name }) => ({ id, name }));
}

/** Where a board object stands on the ground and how it may be changed; null for one without a position. */
export function groundObjectOf(node: CreationFlowNode, colourOf: (colour: string) => string): GroundObject | null {
  if (!node.position) return null;
  const { kind } = node.data;
  const ink = kind === 'drawing' ? inkStrokes(node, colourOf) : [];
  const outlets = stepOutletsOf(node);
  // A drawing keeps the size of its marks, and a frame that is put away the size of its chip.
  const fixed = kind === 'drawing' || node.data.frameCollapsed === true;
  const object: WorldObjectPlacement = {
    ...groundRectOf(node),
    ...(!canvasPlacementUnlocked(node) && { locked: true }),
    ...(!fixed && { resizable: { width: LEAST_CARD.width * GROUND_PER_PX, depth: LEAST_CARD.height * GROUND_PER_PX } }),
    ...(outlets && { outlets }),
    ...(ink.length > 0 && { ink }),
  };
  // A drawing of text marks only has no line to draw: it lies there as a card, and its text is read in it.
  if (kind === 'frame') return { object, landmark: 'frame' };
  return ink.length > 0 ? { object, landmark: 'ink' } : { object };
}

/** The board's connections by place id. The label is the stored one, which is also what a workflow run reads. */
export function groundEdges(edges: readonly Edge[]): WorldObjectEdge[] {
  return edges.map((edge) => ({
    id: edge.id, from: objectPlaceId(edge.source), to: objectPlaceId(edge.target), label: typeof edge.label === 'string' ? edge.label : '',
    ...(Number(edge.style?.strokeWidth) >= STRONG_EDGE_PX && { strong: true }),
  }));
}
