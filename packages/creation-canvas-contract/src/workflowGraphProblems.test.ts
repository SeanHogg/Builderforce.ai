import { describe, expect, it } from 'vitest';
import { workflowGraphProblems } from './workflowGraphProblems.js';

const node = (id: string) => ({ id });
const edge = (id: string, source: string, target: string) => ({ id, source, target });

describe('workflowGraphProblems', () => {
  it('accepts a graph that can run', () => {
    expect(workflowGraphProblems({ nodes: [node('a'), node('b')], edges: [edge('e', 'a', 'b')] })).toEqual([]);
  });

  it('reports an empty graph once', () => {
    expect(workflowGraphProblems({ nodes: [], edges: [edge('e', 'a', 'b')] })).toEqual([{ code: 'no_nodes' }]);
  });

  it('reports every dangling end, source before target', () => {
    expect(workflowGraphProblems({ nodes: [node('a')], edges: [edge('e1', 'x', 'y'), edge('e2', 'a', 'z')] })).toEqual([
      { code: 'unknown_source', edgeId: 'e1', nodeId: 'x' },
      { code: 'unknown_target', edgeId: 'e1', nodeId: 'y' },
      { code: 'unknown_target', edgeId: 'e2', nodeId: 'z' },
    ]);
  });

  it('names the steps a loop keeps from starting', () => {
    expect(workflowGraphProblems({
      nodes: [node('start'), node('a'), node('b')],
      edges: [edge('1', 'start', 'a'), edge('2', 'a', 'b'), edge('3', 'b', 'a')],
    })).toEqual([{ code: 'cycle', nodeIds: ['a', 'b'] }]);
  });

  it('reports a repeated step id', () => {
    expect(workflowGraphProblems({ nodes: [node('a'), node('a')], edges: [] })).toEqual([{ code: 'duplicate_node', nodeId: 'a' }]);
  });
});
