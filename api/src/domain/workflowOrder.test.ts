import { expect, it } from 'vitest';
import { compileDefinition, validateDefinition, type WorkflowDefinition } from './workflowGraph';

it('preserves queue order and appends cyclic nodes once in declaration order', () => {
  const graph: WorkflowDefinition = {
    nodes: ['b', 'a', 'c', 'd'].map(id => ({ id, label: id, kind: 'agent', config: {}, position: { x: 0, y: 0 } })),
    edges: [{ id: '1', source: 'a', target: 'b' }],
  };
  const order = () => compileDefinition(graph).map(step => step.nodeId);
  expect(order()).toEqual(['a', 'c', 'd', 'b']);
  graph.edges.push({ id: '2', source: 'b', target: 'a' });
  expect(validateDefinition(graph)).toMatch(/cycle/);
  expect(order()).toEqual(['c', 'd', 'b', 'a']);
});
