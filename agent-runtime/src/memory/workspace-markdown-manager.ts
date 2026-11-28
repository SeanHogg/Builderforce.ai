import { isAbsolute } from "node:path";
import { releaseWorkspaceMarkdownIndex, searchWorkspaceMarkdownIndex, workspaceMarkdownIndexStatus } from "@builderforce/agent-tools/node-code-index";
import { toPosixRel } from "@builderforce/agent-tools/node-path.js";
import { isIndexStatePath } from "@builderforce/agent-tools/watch-port";
import type { ResolvedMemorySearchConfig } from "../agents/memory-search.js";
import { hashText, listMemoryFiles, normalizeExtraMemoryPaths, readWorkspaceMemoryFile } from "./internal.js";
import { extractKeywords } from "./query-expansion.js";
import type { MemoryProviderStatus, MemorySearchManager, MemorySearchResult } from "./types.js";

const SEARCH_WARMUP_BUDGET_MS = 200;

/** A workspace index never copies explicitly granted external files into the workspace. */
export function canIndexWorkspaceNotes(workspaceDir: string, extraPaths: string[]): boolean {
  return normalizeExtraMemoryPaths(workspaceDir, extraPaths).every((target) => {
    const relative = toPosixRel(workspaceDir, target);
    return relative !== ".." && !relative.startsWith("../") && !isAbsolute(relative)
      && !isIndexStatePath(workspaceDir, target, true);
  });
}

/** The default lexical workspace-note manager shares the code index and its change feed. */
export async function createWorkspaceMarkdownManager(input: {
  workspaceDir: string;
  settings: ResolvedMemorySearchConfig;
  unavailableReason?: string;
  openFallback: () => MemorySearchManager;
  onClose: () => void;
}): Promise<MemorySearchManager> {
  const { workspaceDir, settings, openFallback } = input;
  const extraPaths = normalizeExtraMemoryPaths(workspaceDir, settings.extraPaths);
  const rootId = extraPaths.length ? `workspace-notes:${hashText(JSON.stringify([...extraPaths].sort()))}` : undefined;
  let snapshot = await workspaceMarkdownIndexStatus(workspaceDir, rootId);
  let fallback: MemorySearchManager | undefined;

  async function search(query: string, limit: number, options?: { rebuild?: boolean; waitForIndexMs?: number }) {
    const result = await searchWorkspaceMarkdownIndex({
      root: workspaceDir,
      listNotes: async () => (await listMemoryFiles(workspaceDir, extraPaths)).map((file) => toPosixRel(workspaceDir, file)),
      query,
      limit,
      rootId,
      ...options,
    });
    if (result.indexing && options?.waitForIndexMs !== undefined) return [];
    if (!result.ok || result.indexing || result.partial) return undefined;
    snapshot = { ...snapshot, files: result.indexedFiles ?? 0, chunks: result.indexedChunks ?? 0, dirty: false };
    return result.results ?? [];
  }

  function getFallback(): MemorySearchManager {
    return fallback ??= openFallback();
  }

  return {
    async search(query, opts): Promise<MemorySearchResult[]> {
      if (fallback) return fallback.search(query, opts);
      const trimmed = query.trim();
      const maxResults = opts?.maxResults ?? settings.query.maxResults;
      if (!trimmed || maxResults <= 0) return [];
      const keywords = extractKeywords(trimmed);
      const results = await search(keywords.length ? keywords.join(" ") : trimmed, Math.min(200, Math.floor(maxResults)), {
        waitForIndexMs: SEARCH_WARMUP_BUDGET_MS,
      }).catch(() => undefined);
      if (!results) return getFallback().search(query, opts);
      // The shared index exposes RRF scores. Keep the memory tool's unit score
      // range using the best hit as the denominator, without reordering the hits.
      const best = results.reduce((score, hit) => Math.max(score, hit.score ?? 0), 0);
      const minScore = opts?.minScore ?? settings.query.minScore;
      if (!best) return [];
      return results.flatMap(({ path, startLine, endLine, snippet, score }) => {
        const relativeScore = (score ?? 0) / best;
        return relativeScore >= minScore
          ? [{ path, startLine, endLine, snippet: snippet.slice(0, 700), score: relativeScore, source: "memory" as const }]
          : [];
      });
    },
    readFile: (params) => readWorkspaceMemoryFile(workspaceDir, extraPaths, params),
    status(): MemoryProviderStatus {
      if (fallback) return fallback.status();
      const { path, files, chunks, dirty } = snapshot;
      return {
        backend: "builtin",
        provider: "none",
        requestedProvider: settings.provider,
        workspaceDir,
        dbPath: path,
        files,
        chunks,
        dirty,
        extraPaths: settings.extraPaths,
        sources: ["memory"],
        sourceCounts: [{ source: "memory", files, chunks }],
        fts: { enabled: true, available: true },
        vector: { enabled: false, available: false },
        custom: { searchMode: "fts-only", index: "workspace-markdown" },
      };
    },
    async sync(params) {
      if (fallback || !await search("", 0, { rebuild: params?.force }).catch(() => undefined)) {
        await getFallback().sync?.(params);
      } else {
        params?.progress?.({ completed: snapshot.files, total: snapshot.files });
      }
    },
    probeEmbeddingAvailability: async () => ({ ok: false, error: input.unavailableReason ?? "No embedding provider available (FTS-only mode)" }),
    probeVectorAvailability: async () => false,
    async close() {
      await releaseWorkspaceMarkdownIndex(workspaceDir, rootId);
      await fallback?.close?.();
      input.onClose();
    },
  };
}
