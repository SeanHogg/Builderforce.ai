/** The World's camera speaking the board's terms (`BoardCamera`): object ids, board px and the stored pixel viewport. Pure but for the camera. */

import { FIELD_WEST, GROUND_PER_PX, boardToGround, boundsOf, groundToBoard, type WorldCamera } from '@builderforce/knowledge-graph-view';
import type { BoardCamera } from '../boardCamera';
import type { CreationFlowNode } from '../CreationNode';
import { groundRectOf } from './worldObjects';

const ZOOM_STEP = 1.3;

export function worldBoardCamera(world: WorldCamera, shown: () => readonly CreationFlowNode[], stage: () => { width: number; height: number }): BoardCamera {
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
    show: ({ x, y, zoom }) => {
      const { width, height } = stage();
      if (!(zoom > 0) || !width) return;
      world.look({ ...boardToGround({ x: (width / 2 - x) / zoom, y: (height / 2 - y) / zoom }), width: (width / zoom) * GROUND_PER_PX });
    },
  };
}
