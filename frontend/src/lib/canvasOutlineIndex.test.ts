import { expect, it } from 'vitest';
import { outlineEdgesBySource } from './canvasOutline';

it('keeps outgoing canvas edges in render order, including parallel edges', () => {
  const edges = [{ source: 'a', id: 1 }, { source: 'b', id: 2 }, { source: 'a', id: 3 }];
  const index = outlineEdgesBySource(edges);
  expect(index.get('a')).toEqual([edges[0], edges[2]]);
  expect(index.has('c')).toBe(false);
});
