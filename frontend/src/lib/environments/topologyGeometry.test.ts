import { describe, expect, it } from 'vitest';
import { NODE_H, NODE_W, topologyGeometry } from './topologyGeometry';

const layout = {
  layers: [['db'], ['migrate', 'cache'], ['api']],
  nodes: [],
  edges: [{ from: 'db', to: 'migrate' }, { from: 'migrate', to: 'api' }, { from: 'ghost', to: 'api' }],
};

describe('topologyGeometry', () => {
  const geometry = topologyGeometry(layout);

  it('puts each layer in its own column, left to right', () => {
    const xs = ['db', 'migrate', 'api'].map((id) => geometry.positions[id]!.x);
    expect(xs[0]).toBeLessThan(xs[1]!);
    expect(xs[1]).toBeLessThan(xs[2]!);
    expect(geometry.positions.migrate!.x).toBe(geometry.positions.cache!.x);
    expect(geometry.lanes.map((lane) => lane.layer)).toEqual([0, 1, 2]);
  });

  it('centres a short layer against the tallest one', () => {
    expect(geometry.positions.db!.y).toBeGreaterThan(geometry.positions.migrate!.y);
    expect(geometry.height).toBeGreaterThan(2 * NODE_H);
    expect(geometry.width).toBeGreaterThan(3 * NODE_W);
  });

  it('draws an edge from the right of the dependency to the left of the service, and skips an unknown end', () => {
    expect(geometry.edges.map((edge) => `${edge.from}>${edge.to}`)).toEqual(['db>migrate', 'migrate>api']);
    const first = geometry.edges[0]!;
    expect(first.path.startsWith(`M${geometry.positions.db!.x + NODE_W} `)).toBe(true);
    expect(first.path.endsWith(`${geometry.positions.migrate!.x} ${geometry.positions.migrate!.y + NODE_H / 2}`)).toBe(true);
  });

  it('handles an empty layout', () => {
    expect(topologyGeometry({ layers: [], nodes: [], edges: [] }).edges).toEqual([]);
  });
});
