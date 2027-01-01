/** The World's camera speaking the board's terms (`BoardCamera`): object ids, board px and the stored pixel viewport. Pure but for the camera. */

import { FIELD_WEST, GROUND_PER_PX, HQ_YARD, boardToGround, boundsOf, groundMeets, groundOnShow, groundToBoard, type WorldCamera } from '@builderforce/knowledge-graph-view';
import type { BoardCamera, BoardViewport } from '../boardCamera';
import type { CreationFlowNode } from '../CreationNode';
import { groundRectOf } from './worldObjects';

const ZOOM_STEP = 1.3;

interface StageSize { width: number; height: number }

/** Where a stored pan and zoom look on a stage of this size: the ground point in the middle, and the ground width across. */
const viewOf = ({ x, y, zoom }: BoardViewport, { width, height }: StageSize) => ({
  ...boardToGround({ x: (width / 2 - x) / zoom, y: (height / 2 - y) / zoom }), width: (width / zoom) * GROUND_PER_PX,
});

/**
 * Whether a stored camera would show any of an object or the HQ. It is kept in the px of the screen it was left on, so on another
 * one it can look past everything. `stage` is what the px are read against, `box` the World's own box, which the timeline shortens.
 */
export function viewHoldsSomething(viewport: BoardViewport, stage: StageSize, nodes: readonly CreationFlowNode[], box: StageSize = stage): boolean {
  if (!(viewport.zoom > 0) || !(stage.width > 0) || !(box.width > 0) || !(box.height > 0)) return true;
  const ground = groundOnShow(viewOf(viewport, stage), box);
  return groundMeets(ground, HQ_YARD) || nodes.some((node) => node.position && groundMeets(ground, groundRectOf(node)));
}

export function worldBoardCamera(world: WorldCamera, shown: () => readonly CreationFlowNode[], stage: () => StageSize): BoardCamera {
  const frame = (nodes: readonly CreationFlowNode[]) => {
    const bounds = boundsOf(nodes.filter((node) => node.position).map(groundRectOf));
    if (bounds) world.focus(bounds);
  };
  /** The camera's centre on the board; null while it looks at the HQ's side of the ground. */
  const centre = () => {
    const view = world.view();
    return view.x < FIELD_WEST ? null : groundToBoard(view);
  };
  return {
    focusObjects: (ids) => { const wanted = new Set(ids); frame(shown().filter((node) => wanted.has(node.id))); },
    fit: () => frame(shown()),
    // West of the field stands the HQ: what is pointed there goes to the field's edge.
    pointToBoard: (client) => {
      const at = world.groundAt(client.x, client.y);
      return at && groundToBoard({ x: Math.max(FIELD_WEST, at.x), z: at.z });
    },
    centre,
    zoomIn: () => world.zoom(ZOOM_STEP),
    zoomOut: () => world.zoom(1 / ZOOM_STEP),
    // Kept over the HQ too: a board left there opens there.
    viewport: () => {
      const view = world.view();
      const { width } = view;
      if (!(width > 0)) return undefined;
      const at = groundToBoard(view);
      const { width: across, height: down } = stage();
      const zoom = (across * GROUND_PER_PX) / width;
      return { x: across / 2 - at.x * zoom, y: down / 2 - at.y * zoom, zoom };
    },
    fromAbove: () => world.fromAbove(),
    show: (viewport) => {
      const size = stage();
      if (viewport.zoom > 0 && size.width) world.look(viewOf(viewport, size));
    },
  };
}
