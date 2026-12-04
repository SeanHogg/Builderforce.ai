import type { KEdge, KNode, KnowledgeGraph, NodeRef } from '@seanhogg/builderforce-memory/knowledge';
import type { HistoryCommit } from '../historyPort.js';
import { resolveDossierScope } from './build.js';
import type { DossierInputs, DossierScope } from './inputs.js';

export const ROOT = 'r';
export const NOW = Date.parse('2026-12-01T00:00:00Z');
export const ref = (path: string): NodeRef => `src:${ROOT}::${path}`;

export const file = (path: string, extra: Partial<KNode> = {}): KNode =>
    ({ ref: ref(path), kind: 'file', label: path.split('/').pop()!, pack: 'code', importance: 0.5, origin: 'extracted', ...extra });
export const edge = (from: NodeRef, to: NodeRef, kind = 'references'): KEdge => ({ from, to, kind, weight: 1, origin: 'extracted' });

export function graphOf(nodes: KNode[], edges: KEdge[] = []): KnowledgeGraph {
    return {
        scope: { rootId: ROOT, packs: ['code'], digest: 'v1' }, nodes, edges, findings: [],
        stats: { sources: nodes.length, nodes: nodes.length, edges: edges.length, stale: 0, truncated: false },
    };
}

export const commit = (day: string, who: string, paths: string[], extra: Partial<HistoryCommit> = {}): HistoryCommit => ({
    at: `${day}T00:00:00Z`, paths, fileCount: paths.length, sha: `${who}-${day}`,
    author: { name: who, email: `${who}@x.test` }, subject: 'chore: touch', ...extra,
});

/** A small billing app: one file with badges, its caller, its test, its docs, an entity and a deploy unit. */
export const INVOICE = 'billing/invoice.ts';
export const billingGraph = (): KnowledgeGraph => graphOf([
    file(INVOICE, {
        area: ref('billing'), partition: 'service', app: 'billing', importance: 0.9,
        badges: { owner: '@pay', exports: 1, routes: 'GET /invoices', externals: 'postgres', patterns: 'repository', concurrency: 'queue:bills', entry: 1 },
    }),
    file('ui/page.ts', { area: ref('ui') }),
    file('billing/invoice.test.ts', { area: ref('billing') }),
    file('billing/README.md', { pack: 'docs' }),
    file('docs/adr/0001-invoices.md', { pack: 'docs' }),
    { ref: 'ent:code:invoice', kind: 'entity', label: 'Invoice', pack: 'code', importance: 0, origin: 'extracted' },
    {
        ref: 'ent:code:unit:wrangler.toml#api', kind: 'entity', label: 'api', pack: 'code', importance: 0, origin: 'extracted',
        badges: { type: 'deployable-unit', unitKind: 'worker', cron: '0 * * * *', source: 'billing' },
    },
], [
    edge(ref('ui/page.ts'), ref(INVOICE), 'calls'),
    edge(ref('billing/invoice.test.ts'), ref(INVOICE)),
    edge(ref(INVOICE), ref('ui/page.ts'), 'uses'),
    edge(ref('docs/adr/0001-invoices.md'), ref(INVOICE), 'mentions'),
    edge(ref(INVOICE), 'ent:code:invoice', 'mentions'),
]);

export const HISTORY: HistoryCommit[] = [
    commit('2026-11-20', 'ann', [INVOICE], { subject: 'fix(billing): rounding #12' }),
    commit('2026-06-01', 'bob', [INVOICE], { subject: 'feat: tax BIL-3' }),
    commit('2026-01-10', 'ann', [INVOICE], { added: [INVOICE] }),
];

export const TEXTS: Record<string, string> = {
    [INVOICE]: '/** Totals an invoice. More detail. */\nexport function totalInvoice() {}\n',
    'billing/invoice.test.ts': "describe('invoice', () => { it('adds tax', () => {}); });",
    'docs/adr/0001-invoices.md': '# 1. Invoices are immutable\n\n## Status\nAccepted\n\n## Decision\nNever edit one.\n',
};

export const inputs = (graph: KnowledgeGraph = billingGraph()): DossierInputs =>
    ({ graph, history: HISTORY, readText: async (p) => TEXTS[p], now: NOW });

export const scopeIn = (graph: KnowledgeGraph, query: string = INVOICE): DossierScope => resolveDossierScope(graph, query)!;
