import type { DiagramGraph } from './diagramGraph';

export function diagramIds(graph: DiagramGraph, format: 'mermaid' | 'plantuml'): Map<string, string> {
  const used = new Set<string>();
  const ids = new Map<string, string>();
  const leading = format === 'mermaid' ? /^_+/ : /^[^A-Za-z_]+/;
  for (const vertex of graph.vertices) {
    const base = (vertex.id.replace(/[^A-Za-z0-9_]/g, '_').replace(leading, '') || 'n').slice(0, 40);
    let candidate = /^[0-9]/.test(base) ? `n${base}` : base;
    let suffix = 2;
    while (used.has(candidate)) candidate = `${base}_${suffix++}`;
    used.add(candidate);
    ids.set(vertex.id, candidate);
  }
  return ids;
}
