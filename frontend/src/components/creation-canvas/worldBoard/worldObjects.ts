/** A board's objects and connections as the World stands them on its ground. Pure: one node in, one placement out. */

import type { Edge, NodeChange } from '@/domains/canvas/domain/boardGraph';
import { GROUND_PER_PX, boardRectToGround, type AgentWorldLandmark, type BoardOrigin, type GroundRect, type GroundStroke, type WorldObjectEdge, type WorldObjectPlacement } from '@builderforce/knowledge-graph-view';
import { canvasPendingRemoval } from '@builderforce/creation-canvas-contract';
import { readConnectionStyle } from '@/lib/canvasConnectionStyle';
import { canvasStrokes, HIGHLIGHTER_OPACITY, HIGHLIGHTER_WIDTH_FACTOR, strokeRect, strokeTextSize, type CanvasStroke } from '@/lib/canvasDrawing';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import { isMultiOutletKind, stepOutlets } from '@/domains/workflow/domain/stepOutlets';
import { stepConfigOf, stepKindOf } from '@/domains/workflow/domain/flowStepObject';
import { canvasNodeDimensions, canvasPlacementUnlocked } from '../creationCanvasLayout';
import type { CreationFlowNode } from '../CreationNode';

/** The smallest card a person can make, and the smallest a drawing's marks can be made, board px. */
const LEAST_CARD = { width: 240, height: 130 } as const;
const LEAST_MARKS = 24;
/** An ellipse is drawn on the ground as this many straight pieces. */
const ELLIPSE_PIECES = 32;

/** How the critical path is drawn on the board (`useCanvasRenderedBoard`): at least this heavy. */
const STRONG_EDGE_PX = 3;

/** What a place becomes when its object is not a card on the ground. */
export interface GroundObject { object: WorldObjectPlacement; landmark?: AgentWorldLandmark }

export function groundRectOf(node: CreationFlowNode, origin?: BoardOrigin): GroundRect {
  return boardRectToGround({ ...node.position, ...canvasNodeDimensions(node) }, origin);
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

/** A drawing's marks; none for one of text marks only, which has no line to draw: it lies there as a card, and its text is read in it. */
function inkStrokes(node: CreationFlowNode, colourOf: (colour: string) => string): GroundStroke[] {
  const size = canvasNodeDimensions(node);
  const marks = canvasStrokes(node.data).flatMap<GroundStroke>((stroke) => {
    const words = stroke.tool === 'text' ? stroke.text?.trim() : undefined;
    const line = words ? stroke.points.slice(0, 1) : strokeLine(stroke);
    if (!words && line.length < 2) return [];
    const { width, opacity } = inkOf({ tool: stroke.tool, width: stroke.strokeWidth });
    return [{
      points: line.map((point) => ({ x: (point.x - size.width / 2) * GROUND_PER_PX, z: (point.y - size.height / 2) * GROUND_PER_PX })),
      colour: colourOf(stroke.stroke), width: width * GROUND_PER_PX, opacity,
      ...(words && { text: { words, height: strokeTextSize(stroke) * GROUND_PER_PX } }),
    }];
  });
  return marks.some((mark) => !mark.text) ? marks : [];
}

/** The named ways out of a step that decides; null for every other object, which has one. */
export function stepOutletsOf(node: CreationFlowNode): { id: string; name: string }[] | null {
  if (node.data.kind !== 'flowStep' || !isMultiOutletKind(stepKindOf(node.data))) return null;
  return stepOutlets(stepKindOf(node.data), stepConfigOf(node.data)).map(({ id, name }) => ({ id, name }));
}

interface Size { width: number; height: number }

/** A frame that is put away keeps the size of its chip. */
const sizeFixed = (node: CreationFlowNode): boolean => node.data.frameCollapsed === true;

/** Whether a person may give this object another size, in the World and in the Outline. */
export const cardResizable = (node: CreationFlowNode): boolean => canvasPlacementUnlocked(node) && !sizeFixed(node);

/** The part of a drawing its marks are in: all of it but the band that names it. */
function marksOf(node: CreationFlowNode): Size {
  const { width, height } = canvasNodeDimensions(node);
  const own = Number(node.data.drawingHeight);
  return { width, height: own > 0 && own < height ? own : height };
}

/** The smallest an object can be made, board px. A drawing is only its marks, so it may be smaller than a card. */
export function leastSizeOf(node: CreationFlowNode): Size {
  if (node.data.kind !== 'drawing') return LEAST_CARD;
  return { width: LEAST_MARKS, height: LEAST_MARKS + canvasNodeDimensions(node).height - marksOf(node).height };
}

/** A drawing at another size: its marks are stretched with it, from its corner, so it stays one picture. */
function resizedDrawing(node: CreationFlowNode, size: Size): CreationFlowNode {
  const { measured: _measured, width: _width, height: _height, ...rest } = node;
  const marks = marksOf(node);
  const across = size.width / marks.width;
  const down = (size.height - (canvasNodeDimensions(node).height - marks.height)) / marks.height;
  const strokes = canvasStrokes(node.data).map((stroke) => ({ ...stroke, points: stroke.points.map(({ x, y }) => ({ x: x * across, y: y * down })) }));
  return {
    ...rest,
    style: { ...node.style, ...size },
    data: { ...node.data, strokes, points: strokes[0]?.points ?? [], drawingWidth: size.width, drawingHeight: marks.height * down },
  };
}

/** The change that gives an object another size (board px), never under its smallest; null for one that keeps its size. */
export function cardResizeChange(node: CreationFlowNode, wanted: Size): NodeChange<CreationFlowNode> | null {
  if (!cardResizable(node)) return null;
  const least = leastSizeOf(node);
  const dimensions = { width: Math.max(least.width, wanted.width), height: Math.max(least.height, wanted.height) };
  if (node.data.kind === 'drawing') return { type: 'replace', id: node.id, item: resizedDrawing(node, dimensions) };
  return { type: 'dimensions', id: node.id, dimensions, setAttributes: true, resizing: false };
}

/**
 * Where a board object stands on the ground and how it may be changed; null for one without a position. `askedToRemove` words the
 * question an object waits on when an agent asked to remove it: it is shown on the object until a person answers.
 */
export function groundObjectOf(node: CreationFlowNode, colourOf: (colour: string) => string, askedToRemove?: (agent: string) => string, origin?: BoardOrigin): GroundObject | null {
  if (!node.position) return null;
  const { kind } = node.data;
  const removal = askedToRemove && canvasPendingRemoval(node.data);
  const ink = kind === 'drawing' ? inkStrokes(node, colourOf) : [];
  const outlets = stepOutletsOf(node);
  const least = leastSizeOf(node);
  const object: WorldObjectPlacement = {
    ...groundRectOf(node, origin),
    kind,
    ...(!canvasPlacementUnlocked(node) && { locked: true }),
    ...(node.data.placementHidden === true && { hidden: true }),
    ...(sizeFixed(node) ? { collapsed: true }
      : { resizable: { width: least.width * GROUND_PER_PX, depth: least.height * GROUND_PER_PX, ...(kind === 'frame' && { allSides: true }) } }),
    ...(removal && { waiting: askedToRemove(removal.name) }),
    ...(outlets && { outlets }),
    ...(typeof node.data.systemName === 'string' && node.data.systemName && { systemName: node.data.systemName }),
    ...(ink.length > 0 && { ink }),
  };
  if (kind === 'frame') return { object, landmark: 'frame' };
  return ink.length > 0 ? { object, landmark: 'ink' } : { object };
}

/**
 * The board's connections by place id. The label is the stored one, which is also what a workflow run reads. A connection between two
 * objects that are `out` of what is being read recedes; one that touches a single object in it says how that one relates.
 */
export function groundEdges(edges: readonly Edge[], out: ReadonlySet<string> = new Set()): WorldObjectEdge[] {
  return edges.map((edge) => {
    const { line, ends, router } = readConnectionStyle(edge.data?.connectionStyle);
    return {
      id: edge.id, from: objectPlaceId(edge.source), to: objectPlaceId(edge.target), label: typeof edge.label === 'string' ? edge.label : '',
      ...(Number(edge.style?.strokeWidth) >= STRONG_EDGE_PX && { strong: true }),
      ...(out.has(edge.source) && out.has(edge.target) && { faint: true }),
      ...(line !== 'solid' && { dash: line }),
      ...(ends !== 'arrow' && { ends }),
      ...(router === 'straight' && { straight: true }),
    };
  });
}
