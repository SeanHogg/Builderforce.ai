import { describe, expect, it } from 'vitest';
import { EMPTY_QUERY, exploreNodes, matchesQuery, nodeAccess, nodeFacts, shortRevision, withheldCount } from './nodeQuery';
import { A, B, C, DOC, FACT, MISSING, UTIL, WITHHELD, cyclicFixture } from './explorerFixture';

const graph = cyclicFixture();
const refsOf = (q: Partial<typeof EMPTY_QUERY>, limit = 100) => exploreNodes(graph.nodes, { ...EMPTY_QUERY, ...q }, limit).refs;

describe('exploreNodes over a projection with a cycle and a shared dependency', () => {
    it('reads every node once, the repeated one included, most important first', () => {
        const all = exploreNodes(graph.nodes, EMPTY_QUERY, 100);
        expect(all.total).toBe(7);
        expect(new Set(all.refs).size).toBe(all.refs.length);
        expect(all.refs.slice(0, 4)).toEqual([UTIL, A, B, C]);
    });

    it('searches label and ref, case-insensitively', () => {
        expect(refsOf({ text: 'UTIL' })).toEqual([UTIL, FACT]);
        expect(refsOf({ text: 'app/' })).toEqual([A, B, C]);
        expect(refsOf({ text: 'nothing-like-this' })).toEqual([]);
    });

    it('filters by kind, origin and revision, and combines them with the search', () => {
        expect(refsOf({ kind: 'fact' })).toEqual([FACT]);
        expect(refsOf({ origin: 'human' })).toEqual([FACT]);
        expect(refsOf({ revision: 'stale' })).toEqual([DOC]);
        expect(refsOf({ revision: 'current' })).not.toContain(DOC);
        expect(refsOf({ kind: 'file', text: 'a.ts' })).toEqual([A]);
    });

    it('offers each kind and origin once as a facet', () => {
        expect(exploreNodes(graph.nodes, EMPTY_QUERY, 100).facets).toEqual({ kinds: ['fact', 'file', 'missing'], origins: ['extracted', 'human'] });
    });

    it('bounds the visible subset to the limit and keeps the selected match inside it', () => {
        const page = exploreNodes(graph.nodes, EMPTY_QUERY, 3);
        expect(page.visible).toHaveLength(3);
        expect(page.hidden).toBe(4);
        expect(page.refs).toHaveLength(7);
        const kept = exploreNodes(graph.nodes, EMPTY_QUERY, 3, DOC);
        expect(kept.visible).toHaveLength(3);
        expect(kept.visible.map((n) => n.ref)).toContain(DOC);
    });

    it('matchesQuery is the one predicate the list and the graph share', () => {
        const node = graph.nodes.find((n) => n.ref === DOC)!;
        expect(matchesQuery(node, { ...EMPTY_QUERY, revision: 'stale', text: 'guide' })).toBe(true);
        expect(matchesQuery(node, { ...EMPTY_QUERY, origin: 'model' })).toBe(false);
    });
});

describe('nodeAccess', () => {
    it('lets a projected node be inspected', () => {
        expect(nodeAccess(graph, A)).toBe('ok');
        expect(nodeAccess(graph, FACT)).toBe('ok');
    });

    it('refuses a missing node and a ref the projection does not hold', () => {
        expect(nodeAccess(graph, MISSING)).toBe('missing');
        expect(nodeAccess(graph, ref404())).toBe('missing');
    });

    it('refuses a node the projection links to but withholds', () => {
        expect(nodeAccess(graph, WITHHELD)).toBe('restricted');
        expect(withheldCount(graph)).toBe(1);
    });
});

describe('nodeFacts', () => {
    it('reads the source path, line, revision and staleness the row and the inspector show', () => {
        const a = nodeFacts(graph.nodes.find((n) => n.ref === A)!);
        expect(a).toMatchObject({ path: 'app/a.ts', line: 12, stale: false });
        expect(shortRevision(a.revision!)).toHaveLength(12);
        expect(nodeFacts(graph.nodes.find((n) => n.ref === DOC)!).stale).toBe(true);
        const fact = nodeFacts(graph.nodes.find((n) => n.ref === FACT)!);
        expect(fact.path).toBeUndefined();
        expect(fact.revision).toBeUndefined();
    });
});

function ref404(): string {
    return 'src:cyc::nowhere.ts';
}
