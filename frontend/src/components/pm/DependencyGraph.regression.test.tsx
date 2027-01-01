import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Edge, Node } from '@xyflow/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ list: vi.fn(), dependencies: vi.fn(), removeDependency: vi.fn() }));
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const original = await importOriginal<{ tasksApi: object }>();
  return { ...original, tasksApi: { ...original.tasksApi, ...api } };
});
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => async () => true }));
vi.mock('@/i18n/useErrorMessage', () => ({ useErrorMessage: () => (error: Error) => error.message }));
// What the page hands the renderer: jsdom has no layout, so the renderer itself would draw nothing to look at.
vi.mock('@xyflow/react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ReactFlow: ({ nodes, edges, onEdgeClick }: { nodes: Node[]; edges: Edge[]; onEdgeClick: (event: unknown, edge: Edge) => void }) => <>
    {nodes.map((node) => <p key={node.id} data-testid="task" data-x={node.position.x}>{String(node.data.label)}</p>)}
    {edges.map((edge) => <button key={edge.id} type="button" onClick={(event) => onEdgeClick(event, edge)}>{edge.id}</button>)}
  </>,
}));

import { ComponentScopeProvider } from '@/lib/components/scope';
import { DependencyGraph } from './DependencyGraph';

const task = (id: number) => ({ id, key: `T-${id}`, title: `Task ${id}`, status: 'todo', parentTaskId: null });
const open = async () => {
  api.list.mockResolvedValue([task(1), task(2)]);
  api.dependencies.mockResolvedValue([{ id: 9, predecessorTaskId: 1, successorTaskId: 2, depType: 'finish_to_start' }]);
  render(<ComponentScopeProvider projectId={7}><DependencyGraph /></ComponentScopeProvider>);
  return screen.findByRole('button', { name: 'dep-9' });
};
afterEach(() => vi.clearAllMocks());

describe('the dependency page on a canvas', () => {
  it('draws every task of the project it is pinned to, a later one further along', async () => {
    await open();
    expect(api.list).toHaveBeenCalledWith(7);
    const [first, second] = screen.getAllByTestId('task');
    expect(first).toHaveTextContent('T-1 · Task 1');
    expect(Number(second!.dataset.x)).toBeGreaterThan(Number(first!.dataset.x));
  });

  it('regression: a dependency that could not be removed says why', async () => {
    const edge = await open();
    api.removeDependency.mockRejectedValue(new Error('You cannot change this plan'));
    fireEvent.click(edge);
    expect(await screen.findByRole('alert')).toHaveTextContent('You cannot change this plan');
  });

  it('regression: a page on a card is as tall as it is, so the graph under its form is not cut off', () => {
    const css = readFileSync(resolve(__dirname, '../creation-canvas/styles/bodies.module.css'), 'utf8');
    const rule = /\.componentBody \{([^}]*)\}/.exec(css)![1];
    expect(rule).not.toMatch(/max-height|overflow/);
  });
});
