import { describe, expect, it } from 'vitest';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { postBounded, type TransferPart } from '../../../src/workers/boundedTransfer';
import { GRAPH_RESULT_ARRAYS } from '../../../src/knowledge/graphBuildProtocol';
import type { KnowledgeCall, KnowledgeGraphPartFrame } from '../../../src/knowledge/knowledgeProtocol';
import { graphLoader, type GraphLoadTransport } from './hostGraphLoad';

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
      for (const part of parts) for (const l of listeners) l({ loadId: call.loadId, part });
      return { forwardedGraph: { loadId: call.loadId, head, version } } as T;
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

  it('a transport without a parts channel gets the plain call', async () => {
    const calls: KnowledgeCall[] = [];
    const g = graph(2);
    const transport: GraphLoadTransport = { call: async <T,>(call: KnowledgeCall) => { calls.push(call); return g as T; } };
    expect(await graphLoader(transport)('r')).toBe(g);
    expect(calls[0]).toEqual({ op: 'load', rootId: 'r' });
  });
});
