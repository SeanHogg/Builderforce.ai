import type { CreationFlowNode } from './CreationNode';

/**
 * What moves along with an object: the marks drawn on it, and everything a FRAME holds. THE one rule, asked by the board's drag,
 * the World's drag and its preview.
 */
export function carriedNodeIds(nodes: readonly CreationFlowNode[], id: string, memberIdsOf: (frameId: string) => readonly string[]): string[] {
  const source = nodes.find((node) => node.id === id);
  if (!source) return [];
  const members = source.data.kind === 'frame' ? new Set(memberIdsOf(id)) : null;
  return nodes.filter((node) => node.id !== id && ((node.data.kind === 'drawing' && node.data.annotatesId === id) || members?.has(node.id) === true)).map((node) => node.id);
}
