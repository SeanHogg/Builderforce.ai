import type { CapabilityProvider } from "../index.js";
import { readRepoGraph } from "../knowledge/workspaceAnalysis.js";
import {
  DEFAULT_REPO_MAP_LIMITS,
  RepoGraph,
  renderRepoMap,
  repoMapPort,
  type SerializedRepoGraph,
} from "@builderforce/code/graph";

async function loadGraph({ caps }: { caps: CapabilityProvider }, focus?: string) {
  const read = caps.repoRead!;
  const limits = DEFAULT_REPO_MAP_LIMITS;
  let partial = false;

  const snapshot = await readRepoGraph({
    path: "",
    repoGraph: repoMapPort,
    // Keep the index on the workspace's stable read port, not the per-call wrapper.
    indexKey: read,
    byteBudget: { ...limits, size: text => new TextEncoder().encode(text).byteLength, onLimit() { partial = true; } },
    caps: { ...caps, repoRead: {
      ...read,
      async listFiles(scope, glob, options) {
        const result = await read.listFiles(scope, glob, options);
        const candidates = result.paths?.filter((path) => repoMapPort.accepts(path, 0));
        if (focus && candidates) {
          // Spend the bounded graph budget on the requested file and its neighbors first.
          const dir = focus.slice(0, focus.lastIndexOf('/') + 1);
          const rank = (path: string) => path === focus ? 0 : path.startsWith(dir) ? 1 : 2;
          candidates.sort((a, b) => rank(a) - rank(b));
        }
        partial ||= !!result.truncated || (candidates?.length ?? 0) > limits.maxFiles;
        return { ...result, paths: candidates?.slice(0, limits.maxFiles) };
      },
      async readFile(path) {
        const result = await read.readFile(path);
        if (!result.ok || typeof result.content !== "string") partial ||= repoMapPort.accepts(path, 0);
        return result;
      },
    } },
  });
  return { snapshot: snapshot as SerializedRepoGraph | undefined, partial };
}

/** Direct reference neighbors in the same graph the ranked map renders. */
export async function workspaceGraph(workspace: { caps: CapabilityProvider }, args: Record<string, unknown>) {
  if (typeof args.path !== 'string' || !args.path) throw new Error('Provide a workspace file path');
  const { snapshot, partial } = await loadGraph(workspace, args.path);
  if (!snapshot) return { ok: false, error: 'Workspace graph unavailable' };
  const { paths, out } = snapshot.graph;
  const index = paths.indexOf(args.path);
  if (index < 0) return { ok: false, partial, error: 'Path absent from this graph snapshot' };
  const outgoing = (out[index] ?? []).map(([to, weight]) => ({ path: paths[to], weight }));
  const incoming = out.flatMap((edges, from) => edges.filter(([to]) => to === index)
    .map(([, weight]) => ({ path: paths[from], weight })));
  return { ok: true, path: args.path, partial, incoming: incoming.slice(0, 100), outgoing: outgoing.slice(0, 100),
    truncated: incoming.length > 100 || outgoing.length > 100, count: incoming.length + outgoing.length };
}

export async function workspaceRepoMap(workspace: { caps: CapabilityProvider }, args: Record<string, unknown>) {
  const { snapshot, partial } = await loadGraph(workspace);
  if (!snapshot) return { ok: false, error: "Workspace map unavailable" };
  // readRepoGraph exposes only the fields its callers need. repoMapPort returns the full graph.
  const graph = RepoGraph.fromJSON(snapshot);
  const maxTokens = typeof args.maxTokens === "number" && Number.isFinite(args.maxTokens)
    ? Math.min(8_000, Math.max(200, Math.floor(args.maxTokens)))
    : 1_500;
  const focus = Array.isArray(args.focus) ? args.focus.slice(0, 50).filter((path): path is string => typeof path === "string") : [];
  const query = typeof args.query === "string" ? args.query.slice(0, 10_000) : undefined;
  return { ok: true, map: renderRepoMap(graph, { maxTokens, focus, query }), partial };
}
