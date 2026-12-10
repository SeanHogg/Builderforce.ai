/**
 * Where each node and edge of the topology graph is drawn. Pure: layers become columns, a layer's services are
 * stacked and centred against the tallest layer, and an edge is a curve from the right of its dependency to the
 * left of the service that waits for it.
 */
import type { TopologyLayout } from '@seanhogg/builderforce-webcontainers-core/app/view';

export const NODE_W = 150;
export const NODE_H = 68;
const GAP_X = 70;
const GAP_Y = 18;
const PAD_X = 10;
const TOP = 30;

export interface TopologyGeometry {
  width: number;
  height: number;
  positions: Record<string, { x: number; y: number }>;
  /** One per layer: the x the layer's caption sits at. */
  lanes: Array<{ layer: number; x: number }>;
  edges: Array<{ from: string; to: string; path: string }>;
}

export function topologyGeometry(layout: TopologyLayout): TopologyGeometry {
  const tallest = Math.max(1, ...layout.layers.map((layer) => layer.length));
  const positions: TopologyGeometry['positions'] = {};
  layout.layers.forEach((ids, layer) => {
    const lift = ((tallest - ids.length) * (NODE_H + GAP_Y)) / 2;
    ids.forEach((id, index) => {
      positions[id] = { x: PAD_X + layer * (NODE_W + GAP_X), y: TOP + index * (NODE_H + GAP_Y) + lift };
    });
  });
  const edges = layout.edges.flatMap(({ from, to }) => {
    const a = positions[from];
    const b = positions[to];
    if (!a || !b) return [];
    const startX = a.x + NODE_W;
    const startY = a.y + NODE_H / 2;
    const endY = b.y + NODE_H / 2;
    const path = `M${startX} ${startY} C ${startX + GAP_X / 2} ${startY}, ${b.x - GAP_X / 2} ${endY}, ${b.x} ${endY}`;
    return [{ from, to, path }];
  });
  return {
    width: layout.layers.length * (NODE_W + GAP_X) + PAD_X * 2,
    height: tallest * (NODE_H + GAP_Y) + TOP + 10,
    positions,
    lanes: layout.layers.map((_, layer) => ({ layer, x: PAD_X + layer * (NODE_W + GAP_X) })),
    edges,
  };
}
