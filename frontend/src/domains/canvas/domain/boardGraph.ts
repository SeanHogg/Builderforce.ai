/**
 * The board's graph: the objects and connections as stored in `canvas_data`, and the operations that change a list of them.
 * Pure data and pure functions, so the domain and the World read one shape and no canvas library.
 */
import type { CSSProperties, ReactNode } from 'react';

interface Point { x: number; y: number }
interface Size { width: number; height: number }

/** An object of the board: where it stands, how big it is and what it holds (`data`). */
export interface Node<Data extends Record<string, unknown> = Record<string, unknown>, Type extends string | undefined = string | undefined> {
  id: string;
  type?: Type;
  position: Point;
  data: Data;
  width?: number;
  height?: number;
  measured?: Partial<Size>;
  style?: CSSProperties;
  className?: string;
  zIndex?: number;
  selected?: boolean;
  dragging?: boolean;
  hidden?: boolean;
  draggable?: boolean;
  selectable?: boolean;
  connectable?: boolean;
  deletable?: boolean;
}

/** The head at an end of a connection. */
export interface EdgeMarker { type: 'arrow' | 'arrowclosed'; color?: string | null; width?: number; height?: number }

/** What a person draws: from one object to another, out of a named way (`sourceHandle`) where the first has several. */
export interface Connection { source: string; target: string; sourceHandle: string | null; targetHandle: string | null }

/** A connection of the board, with the looks it is stored with. */
export interface Edge<Data extends Record<string, unknown> = Record<string, unknown>, Type extends string | undefined = string | undefined> {
  id: string;
  type?: Type;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  data?: Data;
  label?: ReactNode;
  style?: CSSProperties;
  className?: string;
  zIndex?: number;
  animated?: boolean;
  selected?: boolean;
  hidden?: boolean;
  deletable?: boolean;
  markerStart?: string | EdgeMarker;
  markerEnd?: string | EdgeMarker;
}

type ListChange<Item> =
  | { type: 'select'; id: string; selected: boolean }
  | { type: 'remove'; id: string }
  | { type: 'add'; item: Item; index?: number }
  | { type: 'replace'; id: string; item: Item };
export type NodeChange<N extends Node = Node> = ListChange<N>
  | { type: 'position'; id: string; position?: Point; dragging?: boolean }
  | { type: 'dimensions'; id: string; dimensions?: Size; setAttributes?: boolean | 'width' | 'height'; resizing?: boolean };
export type EdgeChange<E extends Edge = Edge> = ListChange<E>;

/** The head a new connection is drawn with, spelled as it is stored. */
export const ARROW_CLOSED = 'arrowclosed' as const;

/**
 * The list after `changes`. Items nothing touched keep their identity, and a list nothing touched is returned as it is,
 * so a card re-renders only for its own change.
 */
function applyChanges<T extends { id: string }, C extends { type: string }>(
  items: T[],
  changes: readonly C[],
  applyOne: (item: T, change: C) => T,
): T[] {
  const byId = new Map<string, C[]>();
  const added: C[] = [];
  for (const change of changes) {
    if (change.type === 'add') { added.push(change); continue; }
    const id = (change as unknown as { id: string }).id;
    const held = byId.get(id);
    if (held) held.push(change);
    else byId.set(id, [change]);
  }
  if (!byId.size && !added.length) return items;
  let touched = added.length > 0;
  const next: T[] = [];
  for (const item of items) {
    const own = byId.get(item.id);
    if (!own) { next.push(item); continue; }
    if (own.some((change) => change.type === 'remove')) { touched = true; continue; }
    const changed = own.reduce(applyOne, item);
    if (changed !== item) touched = true;
    next.push(changed);
  }
  if (!touched) return items;
  for (const change of added) {
    const { item, index } = change as unknown as { item: T; index?: number };
    if (index === undefined) next.push(item);
    else next.splice(index, 0, item);
  }
  return next;
}

/** The objects after a person, the World or a program changed some of them. */
export function applyNodeChanges<N extends Node>(changes: readonly NodeChange<N>[], nodes: N[]): N[] {
  return applyChanges(nodes, changes, (node, change) => {
    switch (change.type) {
      case 'replace': return change.item;
      case 'select': return !!node.selected === change.selected ? node : { ...node, selected: change.selected };
      case 'position': {
        const position = change.position ?? node.position;
        const dragging = change.dragging ?? node.dragging;
        const still = position.x === node.position.x && position.y === node.position.y && dragging === node.dragging;
        return still ? node : { ...node, position, ...(dragging === undefined ? {} : { dragging }) };
      }
      case 'dimensions': return change.dimensions ? {
        ...node,
        measured: { ...change.dimensions },
        ...(change.setAttributes === true || change.setAttributes === 'width' ? { width: change.dimensions.width } : {}),
        ...(change.setAttributes === true || change.setAttributes === 'height' ? { height: change.dimensions.height } : {}),
      } : node;
      default: return node;
    }
  });
}

/** The connections after some were selected, replaced, added or removed. */
export function applyEdgeChanges<E extends Edge>(changes: readonly EdgeChange<E>[], edges: E[]): E[] {
  return applyChanges(edges, changes, (edge, change) => {
    switch (change.type) {
      case 'replace': return change.item;
      case 'select': return !!edge.selected === change.selected ? edge : { ...edge, selected: change.selected };
      default: return edge;
    }
  });
}

/** Whether two connections join the same two objects by the same way out and in. */
export const sameEnds = (left: Connection | Edge, right: Connection | Edge): boolean =>
  left.source === right.source
  && left.target === right.target
  && (left.sourceHandle || null) === (right.sourceHandle || null)
  && (left.targetHandle || null) === (right.targetHandle || null);

/** `edges` with the connection added. One that is already there, or that lacks an end, changes nothing. */
export function addEdge(connection: Edge | (Connection & Partial<Edge>), edges: Edge[]): Edge[] {
  if (!connection.source || !connection.target) return edges;
  const edge: Edge = {
    ...connection,
    // The id a connection has always been stored under when its author named none.
    id: connection.id
      || `xy-edge__${connection.source}${connection.sourceHandle || ''}-${connection.target}${connection.targetHandle || ''}`,
  };
  if (edges.some((held) => sameEnds(held, edge))) return edges;
  if (edge.sourceHandle === null) delete edge.sourceHandle;
  if (edge.targetHandle === null) delete edge.targetHandle;
  return edges.concat(edge);
}
