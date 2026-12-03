/**
 * The view's graph LOAD over the host bridge (AE-G077 Phase 4): the webview side of `knowledgeViewLoad.ts`.
 *
 * The host never builds the graph payload on its own heap. A load carries an id; the host hands over the graph worker's bounded
 * parts as `knowledge.graphPart` frames while they arrive, then answers with the head those parts complete — assembled HERE
 * (`assembleBounded`), in the webview's own memory. The view also sends the version of the graph it holds for the same root and
 * query: a host whose build comes to that version answers `unchanged`, and this side returns the graph it already holds.
 *
 * A transport without a parts channel (a test double) gets the plain call, and a plain graph answer (a pack, a server copy,
 * "not reviewed here") passes straight through.
 */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { NotReviewedHere } from '@builderforce/knowledge-graph-view';
import { assembleBounded, PartsReceiver } from '../../../src/workers/boundedTransfer';
import { GRAPH_RESULT_ARRAYS } from '../../../src/knowledge/graphBuildProtocol';
import type { KnowledgeCall, KnowledgeForwardedGraph, KnowledgeForwardedLastSeen, KnowledgeGraphPartFrame, KnowledgeGraphUnchanged, KnowledgeScopeRow } from '../../../src/knowledge/knowledgeProtocol';

export interface GraphLoadTransport {
  call<T>(call: KnowledgeCall): Promise<T>;
  /** Every `knowledge.graphPart` frame; returns the unsubscribe. Absent ⇒ the host answers with the whole graph. */
  onGraphPart?(cb: (frame: KnowledgeGraphPartFrame) => void): () => void;
}

type LoadReply = KnowledgeGraph | NotReviewedHere | null | KnowledgeForwardedGraph | KnowledgeGraphUnchanged;

const isUnchanged = (r: LoadReply): r is KnowledgeGraphUnchanged => !!r && typeof r === 'object' && 'unchanged' in r;
const isForwarded = (r: LoadReply): r is KnowledgeForwardedGraph => !!r && typeof r === 'object' && 'forwardedGraph' in r;

/** The load id prefix the host gives a live refresh's parts (`knowledgeLive.ts`), so a live subscription collects only those. */
export const LIVE_LOAD_PREFIX = 'live-';

/**
 * The parts of a live refresh (`graphForwarded` event): collected under their load id as the host forwards them, put back into a
 * graph when the event with the head arrives. One refresh is in flight at a time, so a new load id drops a half-collected older one.
 */
export function liveGraphParts(t: GraphLoadTransport): { assemble(loadId: string, head: KnowledgeGraph): KnowledgeGraph; close(): void } {
  let current: { loadId: string; parts: PartsReceiver } | undefined;
  const off = t.onGraphPart?.((frame) => {
    if (!frame.loadId.startsWith(LIVE_LOAD_PREFIX)) return;
    if (current?.loadId !== frame.loadId) current = { loadId: frame.loadId, parts: new PartsReceiver() };
    current.parts.accept(frame.part);
  });
  return {
    assemble(loadId, head) {
      const parts = current?.loadId === loadId ? current.parts : new PartsReceiver();
      current = undefined;
      return assembleBounded(head, parts, [...GRAPH_RESULT_ARRAYS]);
    },
    close() { off?.(); current = undefined; },
  };
}

export interface SeenGraph { scopes: KnowledgeScopeRow[]; rootId: string; graph: KnowledgeGraph }

/**
 * The last-seen read: the host's graph worker reads the file, its parts arrive as frames under the call's id and are assembled
 * here. A transport without a parts channel gets the plain call (a whole record in the answer). Null: nothing remembered.
 */
export function lastSeenLoader(t: GraphLoadTransport): () => Promise<SeenGraph | null> {
  let reads = 0;
  return async () => {
    if (!t.onGraphPart) return t.call<SeenGraph | null>({ op: 'lastSeen' });
    const loadId = `seen-${++reads}`;
    const parts = new PartsReceiver();
    const off = t.onGraphPart((frame) => { if (frame.loadId === loadId) parts.accept(frame.part); });
    try {
      const reply = await t.call<SeenGraph | KnowledgeForwardedLastSeen | null>({ op: 'lastSeen', loadId });
      if (reply && 'forwardedLastSeen' in reply) {
        const { scopes, rootId, head } = reply.forwardedLastSeen;
        return { scopes, rootId, graph: assembleBounded(head, parts, [...GRAPH_RESULT_ARRAYS]) };
      }
      return reply;
    } finally {
      off();
      parts.clear();
    }
  };
}

/** The load function of one view: it remembers, per root and query, the graph it last received and that graph's version. */
export function graphLoader(t: GraphLoadTransport): (rootId: string, q?: { focus?: string[]; maxNodes?: number }) => Promise<KnowledgeGraph | NotReviewedHere | null> {
  const held = new Map<string, { version: string; graph: KnowledgeGraph }>();
  let loads = 0;

  async function load(rootId: string, q: { focus?: string[]; maxNodes?: number } | undefined, useHeld: boolean): Promise<KnowledgeGraph | NotReviewedHere | null> {
    const call = { op: 'load', rootId, ...(q?.focus ? { focus: q.focus } : {}), ...(q?.maxNodes ? { maxNodes: q.maxNodes } : {}) } as const;
    if (!t.onGraphPart) return t.call<KnowledgeGraph | NotReviewedHere | null>(call);
    const key = `${rootId}|${JSON.stringify([q?.focus ?? null, q?.maxNodes ?? null])}`;
    const prior = useHeld ? held.get(key) : undefined;
    const loadId = `graph-${++loads}`;
    const parts = new PartsReceiver();
    const off = t.onGraphPart((frame) => { if (frame.loadId === loadId) parts.accept(frame.part); });
    try {
      const reply = await t.call<LoadReply>({ ...call, loadId, ...(prior ? { knownVersion: prior.version } : {}) });
      if (isUnchanged(reply)) {
        if (prior && prior.version === reply.unchanged.version) return prior.graph;
        held.delete(key); // the host believes this view holds a graph it does not: ask again for the whole one
        return await load(rootId, q, false);
      }
      if (isForwarded(reply)) {
        const graph = assembleBounded(reply.forwardedGraph.head, parts, [...GRAPH_RESULT_ARRAYS]);
        held.set(key, { version: reply.forwardedGraph.version, graph });
        return graph;
      }
      held.delete(key); // not a built graph now (not reviewed here, a pack): nothing to compare a later load against
      return reply;
    } finally {
      off();
      parts.clear();
    }
  }

  return (rootId, q) => load(rootId, q, true);
}
