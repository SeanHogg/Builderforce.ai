/**
 * What makes a workflow graph impossible to run: no steps, an edge to a step that is not there, or a loop.
 *
 * ONE owner. The API's `validateDefinition` and `compileDefinition` (`api/src/domain/workflowGraph.ts`) and the object anatomy's
 * workflow checks all read it, so a graph the World shows as sound is a graph the server will accept. Problems are structured
 * (a code and the ids involved); each reader words them for itself.
 */

/** The graph as these rules need to see it. Every wider definition type satisfies it. */
export interface WorkflowGraphShape {
  readonly nodes: readonly { readonly id: string }[];
  readonly edges: readonly { readonly id: string; readonly source: string; readonly target: string }[];
}

export type WorkflowGraphProblem =
  | { readonly code: 'no_nodes' }
  | { readonly code: 'unknown_source' | 'unknown_target'; readonly edgeId: string; readonly nodeId: string }
  /** Two steps share an id, so an edge naming it is ambiguous. */
  | { readonly code: 'duplicate_node'; readonly nodeId: string }
  /** `nodeIds` are the steps that can never start, in declaration order. */
  | { readonly code: 'cycle'; readonly nodeIds: readonly string[] };

/**
 * Kahn's algorithm. The append-only queue is also the result, in stable declaration order for ties. A node on a cycle never
 * reaches in-degree 0, so it is missing from the result. `inDegree` is consumed.
 */
export function topologicalOrder(inDegree: Map<string, number>, out: ReadonlyMap<string, readonly string[]>): string[] {
  const queue = [...inDegree.entries()].filter(([, degree]) => degree === 0).map(([id]) => id);
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    for (const next of out.get(queue[cursor]!) ?? []) {
      const degree = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, degree);
      if (degree === 0) queue.push(next);
    }
  }
  return queue;
}

/** Every problem, in the order a reader should fix them. A graph with a dangling edge is not searched for a cycle. */
export function workflowGraphProblems(graph: WorkflowGraphShape): WorkflowGraphProblem[] {
  if (graph.nodes.length === 0) return [{ code: 'no_nodes' }];

  const ids = new Set<string>();
  const duplicates = new Set<string>();
  for (const { id } of graph.nodes) (ids.has(id) ? duplicates : ids).add(id);

  const dangling = graph.edges.flatMap((edge): WorkflowGraphProblem[] => [
    ...(ids.has(edge.source) ? [] : [{ code: 'unknown_source' as const, edgeId: edge.id, nodeId: edge.source }]),
    ...(ids.has(edge.target) ? [] : [{ code: 'unknown_target' as const, edgeId: edge.id, nodeId: edge.target }]),
  ]);
  const repeated = [...duplicates].map((nodeId): WorkflowGraphProblem => ({ code: 'duplicate_node', nodeId }));
  if (dangling.length) return [...dangling, ...repeated];

  const inDegree = new Map<string, number>([...ids].map((id) => [id, 0]));
  const out = new Map<string, string[]>([...ids].map((id) => [id, []]));
  for (const edge of graph.edges) {
    inDegree.set(edge.target, inDegree.get(edge.target)! + 1);
    out.get(edge.source)!.push(edge.target);
  }
  const ordered = new Set(topologicalOrder(inDegree, out));
  const stuck = [...ids].filter((id) => !ordered.has(id));
  return stuck.length ? [{ code: 'cycle', nodeIds: stuck }, ...repeated] : repeated;
}
