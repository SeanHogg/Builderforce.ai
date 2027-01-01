import { expect, it } from 'vitest';
import { carriedNodesOf } from './canvasCarriedNodes';
import type { CreationFlowNode } from './CreationNode';

const node = (id: string, kind: string, data: object = {}) => ({ id, position: { x: 0, y: 0 }, data: Object.defineProperties({ kind }, Object.getOwnPropertyDescriptors(data)) }) as unknown as CreationFlowNode;

it('carries the marks and a frame\'s members in the board\'s order, once each and never itself', () => {
  const nodes = [node('late', 'note'), node('ink', 'drawing', { annotatesId: 'frame' }), node('frame', 'frame'), node('early', 'note')];
  const carried = carriedNodesOf(nodes, () => ['early', 'ink', 'frame', 'gone', 'late']);
  expect(carried('frame')).toEqual(['late', 'ink', 'early']);
  expect(carried('late')).toEqual([]);
  expect(carried('gone')).toEqual([]);
});

it('regression: asking about every object of a board reads each mark a fixed number of times', () => {
  const readsFor = (count: number) => {
    let reads = 0;
    const notes = Array.from({ length: count }, (_, index) => node(`n${index}`, 'note'));
    const marks = notes.map(({ id }, index) => node(`m${index}`, 'drawing', { get annotatesId() { reads += 1; return id; } }));
    const carried = carriedNodesOf([...notes, ...marks], () => []);
    for (const [index, { id }] of notes.entries()) expect(carried(id)).toEqual([`m${index}`]);
    return reads;
  };
  const small = readsFor(30);
  expect(small).toBeLessThanOrEqual(30 * 4);
  expect([readsFor(100) / 100, readsFor(300) / 300]).toEqual([small / 30, small / 30]);
});
