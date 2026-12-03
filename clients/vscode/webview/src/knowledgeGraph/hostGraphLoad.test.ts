import { describe, expect, it } from 'vitest';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { postBounded, type TransferPart } from '../../../src/workers/boundedTransfer';
import { GRAPH_RESULT_ARRAYS } from '../../../src/knowledge/graphBuildProtocol';
import { liveLoadId, type KnowledgeCall, type KnowledgeGraphPartFrame } from '../../../src/knowledge/knowledgeProtocol';
import { graphLoader, HELD_GRAPHS, liveGraphParts, type GraphLoadTransport } from './hostGraphLoad';

const graph = (n: number): KnowledgeGraph => ({
  scope: { rootId: 'r', packs: [], digest: `d${n}` },
  nodes: Array.from({ length: n }, (_, i) => ({ ref: `src:r::f${i}.ts`, kind: 'file' })),
  edges: [], findings: [],
  stats: { sources: n, nodes: n, edges: 0, stale: 0, truncated: false },
} as unknown as KnowledgeGraph);

/** A host that builds `current()` and answers like `knowledgeViewLoad.ts`: parts first, then the head; `unchanged` on a known version. */
function host(current: () => KnowledgeGraph) {
  const calls: KnowledgeCall[] = [];
  const listeners = new Set<(f: KnowledgeGraphPartFrame) => void>();
  const transport: GraphLoadTransport = {
    onGraphPart: (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    async call<T>(call: KnowledgeCall): Promise<T> {
      calls.push(call);
      if (call.op !== 'load' || !call.loadId) return current() as T;
      const g = current();
      const version = `${g.scope.digest}`;
      if (call.knownVersion === version) return { unchanged: { version } } as T;
      const parts: TransferPart[] = [];
      const head = postBounded((p) => parts.push(p), g, GRAPH_RESULT_ARRAYS, { partBytes: 600 });
      // Counted BEFORE delivery: a receiver appends later parts into the first part's items, which a real transport has cloned.
      const counts: Record<string, number> = {};
      for (const p of parts) counts[p.key] = (counts[p.key] ?? 0) + p.items.length;
      for (const part of parts) for (const l of listeners) l({ loadId: call.loadId, part });
      return { forwardedGraph: { loadId: call.loadId, head, version, parts: counts } } as T;
    },
  };
  return { transport, calls, listeners };
}

describe('graphLoader (AE-G077)', () => {
  it('assembles a graph from the parts the host forwarded, and unsubscribes when done', async () => {
    const h = host(() => graph(30));
    const load = graphLoader(h.transport);
    expect(await load('r')).toEqual(graph(30));
    expect(h.listeners.size).toBe(0);
  });

  it('regression: a reopen on the current version is answered unchanged and returns the graph already held', async () => {
    const h = host(() => graph(30));
    const load = graphLoader(h.transport);
    const first = await load('r');
    const again = await load('r');
    expect(again).toBe(first); // the very graph the view holds: nothing was sent or assembled
    expect(h.calls[1]).toMatchObject({ op: 'load', knownVersion: 'd30' });
  });

  it('a moved graph is loaded whole again', async () => {
    let n = 30;
    const h = host(() => graph(n));
    const load = graphLoader(h.transport);
    await load('r');
    n = 31;
    expect(await load('r')).toEqual(graph(31));
  });

  it('the version is kept per root and query: another focus never answers from this one', async () => {
    const h = host(() => graph(30));
    const load = graphLoader(h.transport);
    await load('r');
    await load('r', { focus: ['src:r::f1.ts'] });
    expect(h.calls[1]).not.toHaveProperty('knownVersion');
  });

  it('a host that says unchanged for a graph this view does not hold is asked again for the whole one', async () => {
    const calls: KnowledgeCall[] = [];
    const g = graph(5);
    const transport: GraphLoadTransport = {
      onGraphPart: () => () => undefined,
      async call<T>(call: KnowledgeCall): Promise<T> {
        calls.push(call);
        if (calls.length === 1) return { unchanged: { version: 'x' } } as T;
        return g as T;
      },
    };
    expect(await graphLoader(transport)('r')).toBe(g);
    expect(calls).toHaveLength(2);
  });

  it('a plain graph answer (a pack, a server copy) passes straight through, and is never held', async () => {
    const calls: KnowledgeCall[] = [];
    const g = graph(2);
    const transport: GraphLoadTransport = { onGraphPart: () => () => undefined, call: async <T,>(call: KnowledgeCall) => { calls.push(call); return g as T; } };
    const load = graphLoader(transport);
    expect(await load('r')).toBe(g);
    expect(calls[0]).toMatchObject({ op: 'load', rootId: 'r', loadId: expect.stringMatching(/^graph-\d+$/) });
    await load('r');
    expect(calls[1]).not.toHaveProperty('knownVersion');
  });

  it('regression: a graph whose parts did not all arrive fails loudly instead of loading smaller', async () => {
    const g = graph(30);
    const transport: GraphLoadTransport = {
      onGraphPart: () => () => undefined, // every part frame is lost
      async call<T>(call: KnowledgeCall): Promise<T> {
        const parts: TransferPart[] = [];
        const head = postBounded((p) => parts.push(p), g, GRAPH_RESULT_ARRAYS, { partBytes: 600 });
        const counts: Record<string, number> = {};
        for (const p of parts) counts[p.key] = (counts[p.key] ?? 0) + p.items.length;
        return { forwardedGraph: { loadId: (call as { loadId: string }).loadId, head, version: 'v', parts: counts } } as T;
      },
    };
    await expect(graphLoader(transport)('r')).rejects.toThrow(/parts_missing/);
  });

  it('regression: the graphs a view holds are a short LRU, not one per root and query it ever opened', async () => {
    const h = host(() => graph(30));
    const load = graphLoader(h.transport);
    const roots = ['a', 'b', 'c', 'd'];
    for (const r of roots) await load(r);
    h.calls.length = 0;
    await load('d'); // newest: still held
    await load('a'); // the oldest was evicted when `d` came in
    expect(h.calls[0]).toHaveProperty('knownVersion');
    expect(h.calls[1]).not.toHaveProperty('knownVersion');
    expect(HELD_GRAPHS).toBe(3);
  });

  it('load ids are unique across loaders, so two sources of one webview never collect each other\'s parts', async () => {
    const h = host(() => graph(30));
    await graphLoader(h.transport)('r');
    await graphLoader(h.transport)('r');
    const ids = h.calls.map((c) => (c as { loadId?: string }).loadId);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('liveGraphParts', () => {
  const partFrames = (loadId: string, g: KnowledgeGraph): { head: KnowledgeGraph; frames: KnowledgeGraphPartFrame[]; counts: Record<string, number> } => {
    const parts: TransferPart[] = [];
    const head = postBounded((p) => parts.push(p), g, GRAPH_RESULT_ARRAYS, { partBytes: 600 });
    const counts: Record<string, number> = {};
    for (const p of parts) counts[p.key] = (counts[p.key] ?? 0) + p.items.length;
    return { head, frames: parts.map((part) => ({ loadId, part })), counts };
  };

  it('regression: two overlapping live subscriptions do not merge each other\'s parts', () => {
    const listeners = new Set<(f: KnowledgeGraphPartFrame) => void>();
    const t: GraphLoadTransport = { call: async () => { throw new Error('unused'); }, onGraphPart: (cb) => { listeners.add(cb); return () => listeners.delete(cb); } };
    const one = liveGraphParts(t, 'live-1');
    const two = liveGraphParts(t, 'live-11');
    const a = partFrames(liveLoadId('live-1', 1), graph(30));
    const b = partFrames(liveLoadId('live-11', 1), graph(40));
    // Interleaved, as two roots' refreshes can arrive.
    const frames = [...a.frames.slice(0, 1), ...b.frames.slice(0, 1), ...a.frames.slice(1), ...b.frames.slice(1)];
    for (const f of frames) for (const l of listeners) l(f);
    expect(one.assemble(liveLoadId('live-1', 1), a.head, a.counts)).toEqual(graph(30));
    expect(two.assemble(liveLoadId('live-11', 1), b.head, b.counts)).toEqual(graph(40));
    one.close();
    two.close();
    expect(listeners.size).toBe(0);
  });

  it('a refresh whose parts were collected under another load is refused, not assembled smaller', () => {
    const t: GraphLoadTransport = { call: async () => { throw new Error('unused'); }, onGraphPart: () => () => undefined };
    const live = liveGraphParts(t, 'live-1');
    const a = partFrames(liveLoadId('live-1', 1), graph(30));
    expect(() => live.assemble(liveLoadId('live-1', 1), a.head, a.counts)).toThrow(/parts_missing/);
  });
});
