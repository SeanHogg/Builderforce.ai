import type { CreationFlowNode } from './CreationNode';

/**
 * What moves along with an object: the marks drawn on it, and everything a FRAME holds, in the board's order. THE one rule, asked
 * by the board's drag, the World's drag and its preview. The board is indexed once, so asking about many objects never searches it
 * again. An object nobody has is carrying nothing.
 */
export function carriedNodesOf(nodes: readonly CreationFlowNode[], memberIdsOf: (frameId: string) => readonly string[]): (id: string) => string[] {
  const order = new Map(nodes.map((node, index) => [node.id, index]));
  const marks = new Map<string, string[]>();
  for (const { id, data } of nodes) {
    if (data.kind !== 'drawing' || typeof data.annotatesId !== 'string') continue;
    const drawn = marks.get(data.annotatesId);
    if (drawn) drawn.push(id);
    else marks.set(data.annotatesId, [id]);
  }
  return (id) => {
    const at = order.get(id);
    if (at === undefined) return [];
    const carried = new Set(marks.get(id));
    if (nodes[at]!.data.kind === 'frame') for (const member of memberIdsOf(id)) if (order.has(member)) carried.add(member);
    carried.delete(id);
    return [...carried].sort((a, b) => order.get(a)! - order.get(b)!);
  };
}

/** {@link carriedNodesOf} for one object. */
export const carriedNodeIds = (nodes: readonly CreationFlowNode[], id: string, memberIdsOf: (frameId: string) => readonly string[]): string[] =>
  carriedNodesOf(nodes, memberIdsOf)(id);
