/**
 * MEM-14's acceptance fixture: a projection with a dependency CYCLE (a → b → c → a), a dependency SHARED by all three
 * (util.ts), a node listed twice, a stale doc, a stored fact, a `missing` node (a link to a file that does not exist)
 * and an edge to a node the projection WITHHOLDS from this caller (`secret/keys.ts`: no node, only the edge).
 */

import type { KNode, KnowledgeGraph } from '@seanhogg/builderforce-memory/knowledge';
import { edge } from '../testing';

export const ROOT = 'cyc';
export const ref = (path: string) => `src:${ROOT}::${path}` as const;

export const A = ref('app/a.ts'), B = ref('app/b.ts'), C = ref('app/c.ts'), UTIL = ref('lib/util.ts');
export const DOC = ref('docs/guide.md'), MISSING = ref('docs/gone.md'), WITHHELD = ref('secret/keys.ts');
export const FACT = 'fact:note:cyc';

const file = (path: string, extra: Partial<KNode> = {}): KNode => ({
    ref: ref(path), kind: 'file', label: path, pack: 'code', importance: 0.5, origin: 'extracted', sourceHash: `h:${path.replace(/\W/g, '')}0123456789abcdef`, ...extra,
});

export function cyclicFixture(): KnowledgeGraph {
    const a = file('app/a.ts', { importance: 0.9, badges: { line: 12 } });
    const b = file('app/b.ts', { importance: 0.8 });
    const c = file('app/c.ts', { importance: 0.7 });
    const util = file('lib/util.ts', { importance: 0.95 });
    const doc = file('docs/guide.md', { pack: 'docs', importance: 0.4, stale: true });
    const missing: KNode = { ref: MISSING, kind: 'missing', label: 'gone.md', pack: 'docs', importance: 0, origin: 'extracted' };
    const fact: KNode = { ref: FACT, kind: 'fact', label: 'Util is shared by every app module', pack: 'code', importance: 0.3, origin: 'human' };
    // `a` listed twice: the projection may repeat a shared node; it is read once.
    const nodes = [a, b, c, util, doc, missing, fact, a];
    const edges = [
        edge(A, B), edge(B, C), edge(C, A, 'references'), // the cycle
        edge(A, UTIL), edge(B, UTIL), edge(C, UTIL), // the shared dependency
        edge(DOC, MISSING, 'links'),
        edge(FACT, UTIL, 'about'),
        edge(A, WITHHELD), // withheld from this caller
    ];
    return {
        scope: { rootId: ROOT, packs: ['code', 'docs'], digest: 'd:cyc' }, nodes, edges, findings: [],
        stats: { sources: 5, nodes: nodes.length, edges: edges.length, stale: 1, truncated: false },
    };
}
