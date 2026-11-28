// @vitest-environment jsdom
/** The changed-since-review set: a live patch adds, an applied fix adds, a finished review clears, and it survives a reload (the viewer's storage). */
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Finding, KnowledgeGraph, NodeRef } from '@seanhogg/builderforce-memory/knowledge';
import type { AppliedFix } from '../fixPorts';
import type { KnowledgeGraphPatch, KnowledgeGraphSource } from '../types';
import { useLiveGraph } from '../useLiveGraph';
import { trackApplies } from './useChangeTrackedSource';
import { changedSince, clearChanged, forgetChangedCache, markChanged, useChangedSinceReview } from './useChangedSinceReview';

const ROOT = 'proj';
const graph: KnowledgeGraph = {
    scope: { rootId: ROOT, packs: ['code'], digest: 'd' },
    nodes: [{ ref: `src:${ROOT}::a.ts` as NodeRef, kind: 'file', label: 'a.ts', pack: 'code', partition: 'entry', importance: 0.5, origin: 'extracted' }],
    edges: [], findings: [], stats: { sources: 1, nodes: 1, edges: 0, stale: 0, truncated: false },
};
const patch = (changed: string[]): KnowledgeGraphPatch => ({ rootId: ROOT, files: [], removedNodes: [], upsertNodes: [], removedEdges: [], upsertEdges: [], stale: [], changed });

// jsdom may run without a usable localStorage (the experimental flag): a fake Storage stands in, like the view's own tests.
const mem = new Map<string, string>();
const fake = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(), key: () => null, length: 0 };

beforeEach(() => {
    mem.clear();
    vi.stubGlobal('localStorage', fake);
    forgetChangedCache();
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('the changed-since-review set', () => {
    it('a live patch adds the files it reports, once, sorted', () => {
        let onPatch: ((p: KnowledgeGraphPatch) => void) | undefined;
        const source = { scopes: async () => [], load: async () => null, subscribeLive: (_r: string, _cb: unknown, p?: (x: KnowledgeGraphPatch) => void) => { onPatch = p; return () => undefined; } } as unknown as KnowledgeGraphSource;
        const graphRef = { current: graph as KnowledgeGraph | null };
        const paint = (g: KnowledgeGraph | null) => { graphRef.current = g; };
        const wrapper = ({ children }: { children: ReactNode }) => <>{children}</>;
        renderHook(() => useLiveGraph(source, { rootId: ROOT, epoch: 0, graphRef, focusRef: { current: [] }, paint }), { wrapper });
        const read = renderHook(() => useChangedSinceReview(ROOT), { wrapper });
        expect(read.result.current).toEqual([]);
        act(() => onPatch!(patch(['src/b.ts', 'src/a.ts'])));
        act(() => onPatch!(patch(['src/a.ts', 'src/c.ts'])));
        expect(read.result.current).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts']);
    });

    it('a fix applied from here adds the files it changed', async () => {
        const applied: AppliedFix = { changed: ['src/x.ts'] };
        const source = { scopes: async () => [], load: async () => null, applyFix: async (_f: Finding) => applied } as unknown as KnowledgeGraphSource;
        const tracked = trackApplies(source, () => ROOT);
        const read = renderHook(() => useChangedSinceReview(ROOT));
        await act(async () => { await tracked.applyFix!({} as Finding); });
        expect(read.result.current).toEqual(['src/x.ts']);
        // The wrapper keeps the rest of the source.
        expect(tracked.scopes).toBe(source.scopes);
    });

    it('a finished review clears it', () => {
        const read = renderHook(() => useChangedSinceReview(ROOT));
        act(() => markChanged(ROOT, ['a.ts', 'b.ts']));
        expect(read.result.current).toHaveLength(2);
        act(() => clearChanged(ROOT));
        expect(read.result.current).toEqual([]);
    });

    it('is kept per root, and survives a reload', () => {
        markChanged(ROOT, ['a.ts']);
        markChanged('other', ['z.ts']);
        forgetChangedCache(); // the webview reloaded: only the storage is left
        expect(changedSince(ROOT)).toEqual(['a.ts']);
        expect(changedSince('other')).toEqual(['z.ts']);
        expect(changedSince(null)).toEqual([]);
    });
});
