/** The board's graph operations: what changes, what keeps its identity, and the id a connection is stored under. */
import { describe, expect, it } from 'vitest';
import { addEdge, applyEdgeChanges, applyNodeChanges, type Edge, type Node } from './boardGraph';

const node = (id: string, extra: Partial<Node> = {}): Node => ({ id, position: { x: 0, y: 0 }, data: {}, ...extra });
const edge = (id: string, source: string, target: string, extra: Partial<Edge> = {}): Edge => ({ id, source, target, ...extra });

describe('addEdge', () => {
  it('regression: names a connection xy-edge__ from its ends and handles', () => {
    expect(addEdge({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' }, []))
      .toEqual([{ id: 'xy-edge__aout-bin', source: 'a', target: 'b', sourceHandle: 'out', targetHandle: 'in' }]);
  });

  it('keeps the id and the fields its author gave', () => {
    expect(addEdge(edge('mine', 'a', 'b', { type: 'blocks' }), [])).toEqual([edge('mine', 'a', 'b', { type: 'blocks' })]);
  });

  it('drops null handles without changing the connection it was given', () => {
    const connection = { source: 'a', target: 'b', sourceHandle: null, targetHandle: null };
    const [added] = addEdge(connection, []);
    expect(added).toStrictEqual({ id: 'xy-edge__a-b', source: 'a', target: 'b' });
    expect(connection).toStrictEqual({ source: 'a', target: 'b', sourceHandle: null, targetHandle: null });
  });

  it('adds no second connection between the same ends and handles, whatever its id', () => {
    const edges = [edge('first', 'a', 'b')];
    expect(addEdge(edge('second', 'a', 'b'), edges)).toBe(edges);
    expect(addEdge({ source: 'a', target: 'b', sourceHandle: null, targetHandle: null }, edges)).toBe(edges);
  });

  it('tells connections apart by handle and by direction', () => {
    const edges = [edge('first', 'a', 'b')];
    expect(addEdge({ source: 'a', target: 'b', sourceHandle: 'out', targetHandle: null }, edges)).toHaveLength(2);
    expect(addEdge(edge('back', 'b', 'a'), edges)).toHaveLength(2);
  });

  it('ignores a connection that lacks an end', () => {
    const edges = [edge('first', 'a', 'b')];
    expect(addEdge(edge('no-source', '', 'b'), edges)).toBe(edges);
    expect(addEdge(edge('no-target', 'a', ''), edges)).toBe(edges);
  });
});

describe('applyNodeChanges', () => {
  it('moves an object and leaves the others the same objects', () => {
    const nodes = [node('a'), node('b')];
    const next = applyNodeChanges([{ type: 'position', id: 'a', position: { x: 5, y: 6 }, dragging: true }], nodes);
    expect(next[0]).toEqual(node('a', { position: { x: 5, y: 6 }, dragging: true }));
    expect(next[1]).toBe(nodes[1]);
    expect(nodes[0]).toEqual(node('a'));
  });

  it('keeps the position when a drag only ends', () => {
    const [ended] = applyNodeChanges([{ type: 'position', id: 'a', dragging: false }], [node('a', { position: { x: 5, y: 6 }, dragging: true })]);
    expect(ended).toEqual(node('a', { position: { x: 5, y: 6 }, dragging: false }));
  });

  it('measures an object, and sizes it only on the sides asked for', () => {
    const dimensions = { width: 30, height: 40 };
    const sized = (setAttributes?: boolean | 'width' | 'height') =>
      applyNodeChanges([{ type: 'dimensions', id: 'a', dimensions, setAttributes }], [node('a')])[0];
    expect(sized()).toEqual(node('a', { measured: dimensions }));
    expect(sized(true)).toEqual(node('a', { measured: dimensions, width: 30, height: 40 }));
    expect(sized('width')).toEqual(node('a', { measured: dimensions, width: 30 }));
    expect(sized('height')).toEqual(node('a', { measured: dimensions, height: 40 }));
  });

  it('selects and deselects', () => {
    const [selected] = applyNodeChanges([{ type: 'select', id: 'a', selected: true }], [node('a')]);
    expect(selected.selected).toBe(true);
    expect(applyNodeChanges([{ type: 'select', id: 'a', selected: false }], [selected])[0].selected).toBe(false);
  });

  it('adds at the end or at an index, replaces and removes', () => {
    const nodes = [node('a'), node('b')];
    const added = applyNodeChanges([{ type: 'add', item: node('first'), index: 0 }, { type: 'add', item: node('last') }], nodes);
    expect(added.map(({ id }) => id)).toEqual(['first', 'a', 'b', 'last']);
    const replacement = node('a', { data: { title: 'new' } });
    const next = applyNodeChanges([{ type: 'replace', id: 'a', item: replacement }, { type: 'remove', id: 'b' }], nodes);
    expect(next).toHaveLength(1);
    expect(next[0]).toBe(replacement);
  });

  it('applies several changes to one object in order', () => {
    const [changed] = applyNodeChanges([
      { type: 'position', id: 'a', position: { x: 1, y: 1 } },
      { type: 'select', id: 'a', selected: true },
      { type: 'position', id: 'a', position: { x: 2, y: 2 } },
    ], [node('a')]);
    expect(changed).toEqual(node('a', { position: { x: 2, y: 2 }, selected: true }));
  });

  it('regression: returns the same list when nothing changes', () => {
    const nodes = [node('a'), node('b', { selected: true })];
    expect(applyNodeChanges([], nodes)).toBe(nodes);
    expect(applyNodeChanges([{ type: 'remove', id: 'gone' }], nodes)).toBe(nodes);
    expect(applyNodeChanges([{ type: 'select', id: 'a', selected: false }, { type: 'select', id: 'b', selected: true }], nodes)).toBe(nodes);
  });
});

describe('applyEdgeChanges', () => {
  const edges = [edge('ab', 'a', 'b'), edge('bc', 'b', 'c')];

  it('selects one connection and leaves the other the same object', () => {
    const next = applyEdgeChanges([{ type: 'select', id: 'ab', selected: true }], edges);
    expect(next[0]).toEqual(edge('ab', 'a', 'b', { selected: true }));
    expect(next[1]).toBe(edges[1]);
  });

  it('adds, replaces and removes', () => {
    const replacement = edge('ab', 'a', 'c');
    const next = applyEdgeChanges([
      { type: 'replace', id: 'ab', item: replacement },
      { type: 'remove', id: 'bc' },
      { type: 'add', item: edge('ca', 'c', 'a') },
    ], edges);
    expect(next.map(({ id }) => id)).toEqual(['ab', 'ca']);
    expect(next[0]).toBe(replacement);
  });

  it('returns the same list when nothing changes', () => {
    expect(applyEdgeChanges([], edges)).toBe(edges);
    expect(applyEdgeChanges([{ type: 'select', id: 'ab', selected: false }], edges)).toBe(edges);
  });
});
