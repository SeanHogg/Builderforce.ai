/**
 * The view's graph LOAD over the host bridge (AE-G077 Phase 4): the webview side of `knowledgeViewLoad.ts`.
 *
 * The host never builds the graph payload on its own heap. A load carries an id; the host hands over the graph worker's bounded
 * parts as `knowledge.graphPart` frames while they arrive, then answers with the head those parts complete (and how many items of
 * each array it sent) — assembled HERE (`assembleBounded`), in the webview's own memory, which fails loudly when a part never
 * arrived. The view also sends the version of the graph it holds for the same root and query: a host whose build comes to that
 * version answers `unchanged`, and this side returns the graph it already holds.
 *
 * A plain graph answer (a pack, a server copy, "not reviewed here") passes straight through.
 */

import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import type { NotReviewedHere } from '@builderforce/knowledge-graph-view';
import { assembleBounded, PartsReceiver } from '../../../src/workers/boundedTransfer';
import { GRAPH_RESULT_ARRAYS } from '../../../src/knowledge/graphBuildProtocol';
import {
  liveLoadPrefix,
  type KnowledgeCall, type KnowledgeForwardedGraph, type KnowledgeForwardedLastSeen, type KnowledgeGraphPartFrame, type KnowledgeGraphUnchanged, type KnowledgePartCounts, type KnowledgeScopeRow,
} from '../../../src/knowledge/knowledgeProtocol';

export interface GraphLoadTransport {
  call<T>(call: KnowledgeCall): Promise<T>;
  /** Every `knowledge.graphPart` frame; returns the unsubscribe. */
  onGraphPart(cb: (frame: KnowledgeGraphPartFrame) => void): () => void;
}

type LoadReply = KnowledgeGraph | NotReviewedHere | null | KnowledgeForwardedGraph | KnowledgeGraphUnchanged;

const isUnchanged = (r: LoadReply): r is KnowledgeGraphUnchanged => !!r && typeof r === 'object' && 'unchanged' in r;
const isForwarded = (r: LoadReply): r is KnowledgeForwardedGraph => !!r && typeof r === 'object' && 'forwardedGraph' in r;

/** How many graphs a view keeps to answer a reopen with (per root and query): the last few it moved between. */
export const HELD_GRAPHS = 3;

/** Load ids are unique across every source of this webview: two sources never collect each other's parts. */
let loadCounter = 0;
const nextLoadId = (prefix: string): string => `${prefix}-${++loadCounter}`;

/** The graph the parts and the head complete, checked against the counts the host said it sent. */
const assembled = (head: KnowledgeGraph, parts: PartsReceiver, expected: KnowledgePartCounts): KnowledgeGraph =>
  assembleBounded(head, parts, [...GRAPH_RESULT_ARRAYS], expected);

/**
 * The parts of one live stream's refreshes (`graphForwarded` events): collected under their load id as the host forwards them, put
 * back into a graph when the event with the head arrives. Only this stream's ids are taken (`liveLoadPrefix`), so two subscriptions
 * never merge. One refresh is in flight at a time, so a new load id drops a half-collected older one.
 */
export function liveGraphParts(t: GraphLoadTransport, stream: string): { assemble(loadId: string, head: KnowledgeGraph, expected: KnowledgePartCounts): KnowledgeGraph; close(): void } {
  const prefix = liveLoadPrefix(stream);
  let current: { loadId: string; parts: PartsReceiver } | undefined;
  const off = t.onGraphPart((frame) => {
    if (!frame.loadId.startsWith(prefix)) return;
    if (current?.loadId !== frame.loadId) current = { loadId: frame.loadId, parts: new PartsReceiver() };
    current.parts.accept(frame.part);
  });
  return {
    assemble(loadId, head, expected) {
      const parts = current?.loadId === loadId ? current.parts : new PartsReceiver();
      current = undefined;
      return assembled(head, parts, expected);
    },
    close() { off(); current = undefined; },
  };
}

export interface SeenGraph { scopes: KnowledgeScopeRow[]; rootId: string; graph: KnowledgeGraph }

/**
 * The last-seen read: the host's graph worker reads the file, its parts arrive as frames under the call's id and are assembled
 * here. Null: nothing remembered.
 */
export function lastSeenLoader(t: GraphLoadTransport): () => Promise<SeenGraph | null> {
  return async () => {
    const loadId = nextLoadId('seen');
    const parts = new PartsReceiver();
    const off = t.onGraphPart((frame) => { if (frame.loadId === loadId) parts.accept(frame.part); });
    try {
      const reply = await t.call<KnowledgeForwardedLastSeen | null>({ op: 'lastSeen', loadId });
      if (!reply) return null;
      const { scopes, rootId, head, parts: expected } = reply.forwardedLastSeen;
      return { scopes, rootId, graph: assembled(head, parts, expected) };
    } finally {
      off();
      parts.clear();
    }
  };
}

/** The load function of one view: it remembers, per root and query, the last few graphs it received and their versions. */
export function graphLoader(t: GraphLoadTransport): (rootId: string, q?: { focus?: string[]; maxNodes?: number }) => Promise<KnowledgeGraph | NotReviewedHere | null> {
  /** Least recently used first: a Map keeps insertion order, and a hit or a set moves its key to the end. */
  const held = new Map<string, { version: string; graph: KnowledgeGraph }>();
  const keep = (key: string, entry: { version: string; graph: KnowledgeGraph }): void => {
    held.delete(key);
    held.set(key, entry);
    while (held.size > HELD_GRAPHS) held.delete(held.keys().next().value as string);
  };

  async function load(rootId: string, q: { focus?: string[]; maxNodes?: number } | undefined, useHeld: boolean): Promise<KnowledgeGraph | NotReviewedHere | null> {
    const call = { op: 'load', rootId, ...(q?.focus ? { focus: q.focus } : {}), ...(q?.maxNodes ? { maxNodes: q.maxNodes } : {}) } as const;
    const key = `${rootId}|${JSON.stringify([q?.focus ?? null, q?.maxNodes ?? null])}`;
    const prior = useHeld ? held.get(key) : undefined;
    const loadId = nextLoadId('graph');
    const parts = new PartsReceiver();
    const off = t.onGraphPart((frame) => { if (frame.loadId === loadId) parts.accept(frame.part); });
    try {
      const reply = await t.call<LoadReply>({ ...call, loadId, ...(prior ? { knownVersion: prior.version } : {}) });
      if (isUnchanged(reply)) {
        if (prior && prior.version === reply.unchanged.version) { keep(key, prior); return prior.graph; }
        held.delete(key); // the host believes this view holds a graph it does not: ask again for the whole one
        return await load(rootId, q, false);
      }
      if (isForwarded(reply)) {
        const { head, version, parts: expected } = reply.forwardedGraph;
        const graph = assembled(head, parts, expected);
        keep(key, { version, graph });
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
