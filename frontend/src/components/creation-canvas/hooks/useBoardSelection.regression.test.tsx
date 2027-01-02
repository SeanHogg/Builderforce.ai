// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

vi.mock('@/lib/activity/tracker', async (original) => ({ ...(await original<Record<string, unknown>>()), trackActivity: vi.fn() }));

import type { CreationFlowNode } from '../CreationNode';
import { useCanvasActionHistory } from '../canvasHistoryContext';
import { CanvasHostValueProvider } from '../canvasHostContext';
import { CanvasTestProviders } from '../testing/CanvasTestProviders';
import { useMergedBoard } from '../testing/mergedCanvasReads';
import { useCanvasEditing } from './useCanvasEditing';
import { useCanvasProposalReview } from './useCanvasProposalReview';
import { useCanvasScope } from './useCanvasScope';

/*
 * regression: an undo, a collaborator or a restored version took an object away and the selection still named it: the toolbar said
 * "2 selected" over nothing, and the Brain was sent a scope with no objects in it.
 */
const note = (id: string) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: id } }) as unknown as CreationFlowNode;
const boardState = { t: (key: string) => key, setFrameFocus: vi.fn(), setNodePanel: vi.fn(), setScopeMode: vi.fn() };
const runtime = { cardsEditable: true, nodesRef: { current: [] as CreationFlowNode[] } };
const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestProviders sessionId="s-selection" boardState={boardState} runtime={runtime}>{children}</CanvasTestProviders>;

function open(...ids: string[]) {
  const { result } = renderHook(() => ({ editing: useCanvasEditing(), scope: useCanvasScope(), board: useMergedBoard(), history: useCanvasActionHistory() }), { wrapper });
  act(() => { result.current.board.setNodes(ids.map(note)); result.current.board.setEdges([]); });
  return result;
}

beforeEach(() => { localStorage.clear(); });

describe('the selection holds only what the board holds', () => {
  it('regression: duplicating two objects and undoing it leaves nothing selected, and the scope is the whole canvas', () => {
    const canvas = open('a', 'b');
    const before = JSON.stringify({ nodes: canvas.current.board.nodes, edges: canvas.current.board.edges });
    act(() => canvas.current.editing.duplicateObjects(['a', 'b']));
    expect(canvas.current.board.selectedIds).toHaveLength(2);
    expect(canvas.current.scope.resolvedScopeMode).toBe('selection');
    act(() => { canvas.current.history.undoStackRef.current.push(before); canvas.current.editing.undo(); });
    expect(canvas.current.board.nodes.map((node) => node.id)).toEqual(['a', 'b']);
    expect(canvas.current.board.selectedIds).toEqual([]);
    expect(canvas.current.scope.resolvedScopeMode).toBe('canvas');
    expect(canvas.current.scope.scopedNodes.map((node) => node.id)).toEqual(['a', 'b']);
  });

  it('regression: a collaborator deleting the selected object lets go of it, and one of two leaves the other', () => {
    const canvas = open('a', 'b', 'c');
    act(() => { canvas.current.board.setSelectedIds(['a']); canvas.current.board.setSelectedId('a'); });
    act(() => canvas.current.board.setNodesOnScreen([note('b'), note('c')]));
    expect([canvas.current.board.selectedId, canvas.current.board.selectedIds, canvas.current.board.selectedNode]).toEqual([null, [], null]);
    expect(canvas.current.scope.resolvedScopeMode).toBe('canvas');
    act(() => canvas.current.board.setSelectedIds(['b', 'c']));
    act(() => canvas.current.board.setNodesOnScreen([note('c')]));
    expect(canvas.current.board.selectedIds).toEqual(['c']);
    expect(canvas.current.scope.scopedNodes.map((node) => node.id)).toEqual(['c']);
  });

  it('regression: moving objects keeps the very same selection, before and after something was let go', () => {
    const canvas = open('a', 'b', 'c');
    act(() => canvas.current.board.setSelectedIds(['a', 'b']));
    const moved = () => act(() => canvas.current.board.setNodes((nodes) => nodes.map((node) => ({ ...node, position: { x: node.position.x + 5, y: 0 } }))));
    const whole = canvas.current.board.selectedIds;
    moved();
    expect(canvas.current.board.selectedIds).toBe(whole);
    act(() => canvas.current.board.setNodes((nodes) => nodes.filter((node) => node.id !== 'a')));
    const left = canvas.current.board.selectedIds;
    expect(left).toEqual(['b']);
    moved();
    expect(canvas.current.board.selectedIds).toBe(left);
  });

  it('regression: an object selected just before it lands on the board is selected once it is there', () => {
    const canvas = open('a');
    act(() => canvas.current.board.setSelectedId('late'));
    expect(canvas.current.board.selectedId).toBeNull();
    act(() => canvas.current.board.setNodes((nodes) => [...nodes, note('late')]));
    expect(canvas.current.board.selectedNode?.id).toBe('late');
  });

  it('regression: a deleted object is let go of, the others stay selected, and bringing it back does not select it', () => {
    const canvas = open('a', 'b', 'c');
    const before = JSON.stringify({ nodes: canvas.current.board.nodes, edges: canvas.current.board.edges });
    act(() => canvas.current.board.setSelectedIds(['a', 'b']));
    runtime.nodesRef.current = canvas.current.board.nodes;
    act(() => canvas.current.editing.deleteObjects(['a']));
    expect(canvas.current.board.selectedIds).toEqual(['b']);
    act(() => { canvas.current.history.undoStackRef.current.push(before); canvas.current.editing.undo(); });
    expect(canvas.current.board.nodes.map((node) => node.id)).toEqual(['a', 'b', 'c']);
    expect(canvas.current.board.selectedIds).toEqual(['b']);

    act(() => { canvas.current.board.setSelectedId('c'); canvas.current.board.setSelectedIds(['c']); });
    act(() => canvas.current.editing.deleteObjects(['c']));
    act(() => canvas.current.board.setNodes((nodes) => [...nodes, note('c')]));
    expect([canvas.current.board.selectedId, canvas.current.board.selectedIds]).toEqual([null, []]);
  });

  it('regression: while a selected object has yet to land, every edit of the board keeps the same selection', () => {
    const canvas = open('a');
    act(() => canvas.current.board.setSelectedIds(['a', 'late']));
    const waiting = canvas.current.board.selectedIds;
    expect(waiting).toEqual(['a']);
    act(() => canvas.current.board.setNodes((nodes) => nodes.map((node) => ({ ...node, position: { x: 9, y: 9 } }))));
    expect(canvas.current.board.selectedIds).toBe(waiting);
    act(() => canvas.current.board.setNodes((nodes) => [...nodes, note('late')]));
    expect(canvas.current.board.selectedIds).toEqual(['a', 'late']);
  });
});

/** A board of these objects whose one proposal, already accepted, deletes `a`. */
function proposedDelete(sessionId: string) {
  const sessionState = { proposedChanges: [{ id: 'p1', type: 'object.delete', objectId: 'a' }], acceptedProposalIds: new Set(['p1']) };
  const reviewRuntime = { ...runtime, stage: { reset: vi.fn() }, entryApp: { pending: false }, setAutoApplyMode: vi.fn() };
  const { result } = renderHook(() => ({ review: useCanvasProposalReview({ evaluateCanvas: vi.fn() }), board: useMergedBoard() }), {
    wrapper: ({ children }: { children: ReactNode }) => <CanvasHostValueProvider value={{} as never}>
      <CanvasTestProviders sessionId={sessionId} boardState={boardState} sessionState={sessionState} runtime={reviewRuntime}>{children}</CanvasTestProviders>
    </CanvasHostValueProvider>,
  });
  return result;
}

it('regression: a proposal that deletes the object a System\'s name is on leaves the name with the System', async () => {
  const result = proposedDelete('s-proposal-name');
  const named = { ...note('a'), data: { ...note('a').data, systemName: 'Launch' } } as CreationFlowNode;
  act(() => { result.current.board.setNodes([named, note('b')]); result.current.board.setEdges([{ id: 'ab', source: 'a', target: 'b' }]); });
  await act(async () => { await result.current.review.applyProposedChanges(); });
  expect(result.current.board.nodes.map(({ id, data }) => [id, data.systemName])).toEqual([['b', 'Launch']]);
});

it('regression: a proposal that deletes one of the selected objects leaves the others selected', async () => {
  const result = proposedDelete('s-proposal');
  act(() => { result.current.board.setNodes(['a', 'b'].map(note)); result.current.board.setEdges([]); });
  act(() => { result.current.board.setSelectedId('a'); result.current.board.setSelectedIds(['a', 'b']); });
  await act(async () => { await result.current.review.applyProposedChanges(); });
  expect(result.current.board.nodes.map((node) => node.id)).toEqual(['b']);
  expect([result.current.board.selectedId, result.current.board.selectedIds]).toEqual([null, ['b']]);
});
