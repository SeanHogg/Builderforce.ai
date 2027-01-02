/** The World's camera speaking the board's terms (`BoardCamera`): object ids, board px and the stored pixel viewport. Pure but for the camera. */

import { FIELD_WEST, GROUND_PER_PX, HQ_YARD, boardToGround, boundsOf, groundMeets, groundOnShow, groundRectOfArea, groundToBoard, looksPastSession, type WorldCamera } from '@builderforce/knowledge-graph-view';
import type { BoardCamera, BoardViewport } from '../boardCamera';
import type { CreationFlowNode } from '../CreationNode';
import { FIELD_PLACE, type BoardPlace } from './boardPlace';
import { groundRectOf } from './worldObjects';

const ZOOM_STEP = 1.3;

interface StageSize { width: number; height: number }

/** Where a stored pan and zoom look on a stage of this size: the ground point in the middle, and the ground width across. */
const viewOf = ({ x, y, zoom }: BoardViewport, { width, height }: StageSize, { origin }: BoardPlace) => ({
  ...boardToGround({ x: (width / 2 - x) / zoom, y: (height / 2 - y) / zoom }, origin), width: (width / zoom) * GROUND_PER_PX,
});

/** The ground point nearest to this one that is the board's: in its session's area, or on the field, which begins east of the HQ. */
const onBoard = ({ x, z }: { x: number; z: number }, { area }: BoardPlace) => (area
  ? { x: Math.min(area.x + area.w, Math.max(area.x, x)), z: Math.min(area.y + area.h, Math.max(area.y, z)) }
  : { x: Math.max(FIELD_WEST, x), z });

/**
 * Whether a stored camera would show any of the session: its ground or an object on it, or the HQ where a board has no ground of its own.
 * It is kept in the px of the screen it was left on, so on another
 * one it can look past everything. `stage` is what the px are read against, `box` the World's own box, which the timeline shortens.
 */
export function viewHoldsSomething(viewport: BoardViewport, stage: StageSize, nodes: readonly CreationFlowNode[], box: StageSize = stage, place: BoardPlace = FIELD_PLACE): boolean {
  if (!(viewport.zoom > 0) || !(stage.width > 0) || !(box.width > 0) || !(box.height > 0)) return true;
  const ground = groundOnShow(viewOf(viewport, stage, place), box);
  return groundMeets(ground, place.area ? groundRectOfArea(place.area) : HQ_YARD) || nodes.some((node) => node.position && groundMeets(ground, groundRectOf(node, place.origin)));
}

/**
 * Whether a stored camera is no view of the session but the World's own opening, which was once kept as if somebody had looked there.
 * What a person looked at themselves (`own`) never is.
 */
export function isWorldOpening(viewport: BoardViewport, stage: StageSize, place: BoardPlace): boolean {
  if (viewport.own || !place.area || !(viewport.zoom > 0)) return false;
  return looksPastSession(viewOf(viewport, stage, place), groundRectOfArea(place.area), stage);
}

export function worldBoardCamera(world: WorldCamera, shown: () => readonly CreationFlowNode[], stage: () => StageSize, place: () => BoardPlace = () => FIELD_PLACE): BoardCamera {
  const frame = (nodes: readonly CreationFlowNode[]) => {
    const bounds = boundsOf(nodes.filter((node) => node.position).map((node) => groundRectOf(node, place().origin)));
    if (bounds) world.focus(bounds);
  };
  /** The camera's centre on the board; null while it looks at ground that is not the board's. */
  const centre = () => {
    const { x, z } = world.view(), at = onBoard({ x, z }, place());
    return at.x === x && at.z === z ? groundToBoard(at, place().origin) : null;
  };
  return {
    focusObjects: (ids) => { const wanted = new Set(ids); frame(shown().filter((node) => wanted.has(node.id))); },
    fit: () => frame(shown()),
    // What is pointed off the board's ground goes to its edge.
    pointToBoard: (client) => {
      const at = world.groundAt(client.x, client.y);
      return at && groundToBoard(onBoard(at, place()), place().origin);
    },
    centre,
    zoomIn: () => world.zoom(ZOOM_STEP),
    zoomOut: () => world.zoom(1 / ZOOM_STEP),
    // Kept over the HQ too: a board left there opens there.
    viewport: () => {
      const view = world.view();
      const { width } = view;
      if (!(width > 0)) return undefined;
      const at = groundToBoard(view, place().origin);
      const { width: across, height: down } = stage();
      const zoom = (across * GROUND_PER_PX) / width;
      return { x: across / 2 - at.x * zoom, y: down / 2 - at.y * zoom, zoom };
    },
    fromAbove: () => world.fromAbove(),
    show: (viewport) => {
      const size = stage();
      if (viewport.zoom > 0 && size.width) world.look(viewOf(viewport, size, place()));
    },
  };
}
