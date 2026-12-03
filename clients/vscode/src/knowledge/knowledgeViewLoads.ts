/**
 * The bridge's FORWARDED view loads (split out of `knowledgeBridge.ts`): the graph load and the last-seen read the webview asks
 * for as parts (`knowledgeViewLoad.ts`), with the host's notes around them (rights, the sync status's counts, the worker's
 * last-seen outcome, the trace facts). The bridge delegates here and holds none of it.
 */

import type { FactRightsCache } from "@builderforce/agent-tools/knowledge";
import type { ForwardedLoadHost } from "./knowledgeViewLoad";
import { loadForwarded, readLastSeenForwarded } from "./knowledgeViewLoad";
import type { LiveGraphHandlers } from "./knowledgeLive";
import type { KnowledgeEvent, KnowledgeForwardedGraph, KnowledgeForwardedLastSeen, KnowledgeGraphUnchanged, KnowledgeScopeRow } from "./knowledgeProtocol";
import type { TracedCall } from "./knowledgeLoadTrace";
import type { KnowledgeLastSeenHost } from "./knowledgeLastSeenHost";
import type { LastBuiltCounts } from "./lastBuiltCounts";
import type { GraphQuery } from "./knowledgeService";

export interface ViewLoadsDeps {
  secrets: ForwardedLoadHost["secrets"];
  /** Posts a part frame; the post's promise, when there is one, is what the load waits for (backpressure). */
  post: ForwardedLoadHost["post"];
  seen: KnowledgeLastSeenHost;
  built: LastBuiltCounts;
  rights: FactRightsCache;
  /** The scopes the view last listed (or reads them): written beside the graph the next open paints first. */
  scopes(): Promise<KnowledgeScopeRow[]>;
}

export interface ViewLoadCall {
  rootId: string;
  query: GraphQuery;
  focus: boolean;
  loadId: string;
  knownVersion?: string;
}

export class KnowledgeViewLoads {
  constructor(private readonly deps: ViewLoadsDeps) {}

  /**
   * One root's local graph as parts. `undefined`: this machine holds no review of the root (the bridge answers from the server or
   * says "not reviewed here"). A reopen on the current version answers `unchanged`.
   */
  async load(call: ViewLoadCall, traced: TracedCall, signal: AbortSignal | undefined): Promise<KnowledgeForwardedGraph | KnowledgeGraphUnchanged | undefined> {
    const { deps } = this;
    const full = !call.focus;
    const forwarded = await loadForwarded(
      { secrets: deps.secrets, post: deps.post, onNearDuplicates: (pairs) => traced.set({ nearDuplicates: pairs }) },
      {
        rootId: call.rootId, query: call.query, loadId: call.loadId, ...(call.knownVersion ? { knownVersion: call.knownVersion } : {}),
        // Only a FULL load is what the next open paints first (a focus load is a partial picture); the worker writes it, after answering.
        ...(full ? { lastSeen: deps.seen.target(await deps.scopes()), onLastSeen: (report) => deps.seen.noteWorkerWrite(call.rootId, report) } : {}),
      },
      traced.timer, signal,
    );
    if (forwarded.kind === "unchanged") return forwarded.reply;
    if (forwarded.kind !== "graph") return undefined;
    const { summary, reply } = forwarded;
    traced.set({ nodes: summary.nodes, edges: summary.edges, sources: summary.sources, ...(summary.truncated ? { truncated: true } : {}) });
    traced.timer.phase("hostState", () => {
      deps.rights.loaded(call.rootId, summary.digest);
      // The sync status counts from the last FULL load only.
      if (full) deps.built.noteCounts(call.rootId, summary.counts);
    });
    return reply;
  }

  /** What a live subscription forwards its refreshes through: parts to the webview, the counts noted, `graphForwarded` to say they are complete. */
  liveForwarded(rootId: string, stream: string, event: (e: KnowledgeEvent) => void): LiveGraphHandlers["forwarded"] {
    return {
      stream, post: this.deps.post,
      onGraph: ({ loadId, head, summary, changed, parts }) => {
        this.deps.built.noteCounts(rootId, summary.counts);
        event({ stream, type: "graphForwarded", loadId, head, changed, parts });
      },
    };
  }

  /** The last-seen read as parts: the host notes the counts and says why on a miss. */
  async lastSeen(loadId: string, traced: TracedCall): Promise<KnowledgeForwardedLastSeen | null> {
    const { seen, built, post } = this.deps;
    const { storageDir, key } = seen.target([]);
    const read = await readLastSeenForwarded({ post }, { storageDir, key, loadId }, traced.timer);
    if (read.kind === "miss") {
      traced.set({ via: read.reason });
      seen.note("lastSeen", `read missed (${read.reason}); key=${key}`);
      return null;
    }
    const { summary } = read;
    // The snapshot is the last graph built for its root: the sync status counts from it until a fresher one is built. A snapshot
    // that names no root is not noted (a digest is never a root id).
    const rootId = summary.seen?.rootId;
    if (rootId) built.noteSnapshotCounts(rootId, summary.counts);
    traced.set({ nodes: summary.nodes, edges: summary.edges, sources: summary.sources, ...(summary.truncated ? { truncated: true } : {}) });
    return read.reply;
  }
}
