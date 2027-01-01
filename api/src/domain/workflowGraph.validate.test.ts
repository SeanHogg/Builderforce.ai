import { describe, expect, it } from 'vitest';
import { validateDefinition, type WorkflowDefinition } from './workflowGraph';

const graph = (ids: string[], edges: Array<[string, string, string]>): WorkflowDefinition => ({
  nodes: ids.map((id) => ({ id, label: id, kind: 'agent', config: {}, position: { x: 0, y: 0 } })),
  edges: edges.map(([id, source, target]) => ({ id, source, target })),
});

describe('regression: validateDefinition keeps its answers after its rules moved to the shared contract', () => {
  it('answers null for a sound graph', () => {
    expect(validateDefinition(graph(['a', 'b'], [['e', 'a', 'b']]))).toBeNull();
  });

  it('keeps every message, and reports the first problem only', () => {
    expect(validateDefinition(graph([], []))).toBe('Workflow has no nodes.');
    expect(validateDefinition(graph(['a'], [['e1', 'x', 'y'], ['e2', 'a', 'z']]))).toBe('Edge e1 references unknown source node x.');
    expect(validateDefinition(graph(['a'], [['e1', 'a', 'z']]))).toBe('Edge e1 references unknown target node z.');
    expect(validateDefinition(graph(['a', 'b'], [['1', 'a', 'b'], ['2', 'b', 'a']]))).toBe('Workflow graph contains a cycle.');
  });

  it('still refuses a repeated step id', () => {
    expect(validateDefinition(graph(['a', 'a'], []))).toBe('Workflow graph contains a cycle.');
  });
});
