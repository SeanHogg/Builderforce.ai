/** Build a bounded, local map through the same agent-scoped file port used by read_file. */
import type { RepoReadCapability, RepoSemanticCapability } from "@builderforce/agent-tools";
import {
  DEFAULT_REPO_MAP_LIMITS as limits, isMapCandidate, RepoGraph, RepoGraphBuilder, renderRepoMap, searchRepoSymbols,
} from "@builderforce/code/graph";

export function environmentGraph(repo: RepoReadCapability, signal?: AbortSignal): RepoSemanticCapability {
  async function load() {
    const listing = await repo.listFiles();
    if (!listing.ok) throw new Error(listing.error ?? "Cannot list environment files");
    const builder = new RepoGraphBuilder();
    let bytes = 0;
    for (const path of (listing.paths ?? []).slice(0, limits.maxFiles)) {
      signal?.throwIfAborted();
      if (!isMapCandidate(path, 0)) continue;
      const file = await repo.readFile(path);
      if (!file.ok || !file.content || file.truncated) continue;
      const size = new TextEncoder().encode(file.content).length;
      if (!isMapCandidate(path, size)) continue;
      bytes += size;
      if (bytes > limits.maxTotalBytes) break;
      builder.addFile(path, file.content);
    }
    return RepoGraph.fromJSON(builder.build());
  }
  return {
    async repoMap(opts) {
      return { ok: true, map: renderRepoMap(await load(), { maxTokens: opts?.maxTokens ?? 1500, focus: opts?.focus ?? [], query: opts?.query ?? null }) };
    },
    async search(query, opts) {
      const hits = searchRepoSymbols(await load(), query, { limit: opts?.limit ?? 8, scope: opts?.scope ?? null });
      const results = hits.map(({ path, line, signature, score, symbol }) => ({
        path, startLine: line, endLine: line, symbol, snippet: signature, score, source: "keyword" as const,
      }));
      return { ok: true, query, total: results.length, results };
    },
  };
}
