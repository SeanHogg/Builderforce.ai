import { outlineOf, outlineRef, pathOfRef, type KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { SideFacts } from './contract.js';

/** The file→file imports and the file badges of a graph, repository-relative. */
export function graphShape(graph: KnowledgeGraph, project: (path?: string) => string | undefined = path => path): Pick<SideFacts, "imports" | "badges"> {
  const outline = outlineOf(graph);
  const pathOf = (index: number): string | undefined => {
    const file = outline.files[index];
    return file ? project(pathOfRef(outlineRef(outline, file)) ?? file.path) : undefined;
  };
  const imports = new Map<string, string[]>();
  for (const [from, to] of outline.links) {
    const a = pathOf(from), b = pathOf(to);
    if (a === undefined || b === undefined) continue;
    const targets = imports.get(a);
    if (targets) targets.push(b);
    else imports.set(a, [b]);
  }
  const badges = new Map<string, Readonly<Record<string, number | string>>>();
  outline.files.forEach((file, index) => {
    const p = pathOf(index);
    if (p !== undefined && file.badges) badges.set(p, file.badges);
  });
  for (const node of graph.nodes) {
    if (node.kind !== "file" || !node.badges) continue;
    const p = project(pathOfRef(node.ref));
    if (p !== undefined) badges.set(p, { ...(badges.get(p) ?? {}), ...node.badges });
  }
  return { imports, badges };
}
