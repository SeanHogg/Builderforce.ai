// @vitest-environment jsdom
/** The ghosts "What am I missing?" stands: what the checklist reads, and the hook that provides them round the stage. */
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { DEFAULT_KNOWLEDGE_GRAPH_LABELS as L } from '../labels';
import { capabilityNames, NO_GHOSTS, symbolRefsOf, useAskedGhosts } from './askedGhosts';
import type { QuestionId } from './questions';
import { model } from './testFixtures';

/** A graph whose `nodes` counts its reads: the hook must not walk it unless the question stands ghosts. */
function countingGraph(nodes: KnowledgeGraph['nodes']) {
    const graph = { reads: 0, get nodes() { graph.reads++; return nodes; } };
    return graph;
}

const symbol = (ref: string) => ({ ref, kind: 'symbol' }) as unknown as KnowledgeGraph['nodes'][number];

describe('capabilityNames', () => {
    it('reads every station\'s name and file refs, then the graph\'s symbol refs', () => {
        const [a, b] = model.stations;
        expect(capabilityNames([a!, b!])).toEqual([a!.name, ...a!.refs, b!.name, ...b!.refs]);
        expect(capabilityNames([a!], ['src:sys::api/routes.ts#healthCheck'])).toEqual([a!.name, ...a!.refs, 'src:sys::api/routes.ts#healthCheck']);
        expect(capabilityNames([])).toEqual([]);
    });

    it('takes only symbols from the graph', () => {
        expect(symbolRefsOf({ nodes: [symbol('src:sys::a.ts#f'), { ref: 'src:sys::a.ts', kind: 'file' } as never] })).toEqual(['src:sys::a.ts#f']);
    });
});

describe('useAskedGhosts', () => {
    const run = (question: QuestionId, graph: Pick<KnowledgeGraph, 'nodes'>, onAdd?: (ask: string) => void) =>
        renderHook(({ q, add }) => useAskedGhosts({ question: q, stations: { stations: model.stations } }, graph, L, add), { initialProps: { q: question, add: onAdd } });

    it('regression: does not read the graph\'s symbols while the question stands no ghosts', () => {
        const graph = countingGraph([symbol('src:sys::api/routes.ts#healthCheck')]);
        const { result } = run('wrong', graph);
        expect(graph.reads).toBe(0);
        expect(result.current).toBe(NO_GHOSTS);
    });

    it('reads them once the question is asked, so a symbol answers a fundamental', () => {
        const graph = countingGraph([symbol('src:sys::api/routes.ts#rateLimiter')]);
        const { result } = run('missing', graph, vi.fn());
        expect(graph.reads).toBeGreaterThan(0);
        expect(result.current.ghosts.map((g) => g.id)).not.toContain('rate');
        expect(result.current.zoomTo).toBe(66);
    });

    it('regression: a new compose callback is attached without rescanning (the ghosts keep their identity)', () => {
        const graph = countingGraph([]);
        const first = vi.fn(), second = vi.fn();
        const { result, rerender } = run('missing', graph, first);
        const ghosts = result.current.ghosts;
        expect(result.current.onAdd).toBe(first);
        rerender({ q: 'missing', add: second });
        expect(result.current.onAdd).toBe(second);
        expect(result.current.ghosts).toBe(ghosts);
    });
});
