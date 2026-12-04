import { describe, expect, it, vi } from 'vitest';
import { buildDossier, resolveDossierScope } from './build.js';
import { billingGraph, file, graphOf, INVOICE, inputs, ref, ROOT, scopeIn } from './fixtures.test-util.js';
import type { DossierExtractor } from './inputs.js';

describe('resolveDossierScope', () => {
    const graph = billingGraph();
    it('takes a ref, the root, a path, a folder and a unique suffix', () => {
        expect(resolveDossierScope(graph, ref(INVOICE))?.paths).toEqual([INVOICE]);
        expect(resolveDossierScope(graph, ROOT)?.paths).toHaveLength(5);
        expect(resolveDossierScope(graph, INVOICE)?.ref).toBe(ref(INVOICE));
        expect(resolveDossierScope(graph, 'billing')?.paths).toHaveLength(3);
        expect(resolveDossierScope(graph, 'page.ts')?.paths).toEqual(['ui/page.ts']);
    });

    it('answers nothing for ambiguous, unknown, empty or oversized text', () => {
        const twins = graphOf([file('a/x.ts'), file('b/x.ts')]);
        expect(resolveDossierScope(twins, 'x.ts')).toBeUndefined();
        expect(resolveDossierScope(graph, 'nope')).toBeUndefined();
        expect(resolveDossierScope(graph, '  ')).toBeUndefined();
        expect(resolveDossierScope(graph, 'a'.repeat(513))).toBeUndefined();
    });
});

describe('buildDossier', () => {
    it('keeps the contract: sorted answers with views, no gaps when every facet answers', async () => {
        const i = inputs();
        const dossier = await buildDossier(scopeIn(i.graph), i);
        expect(dossier).toMatchObject({
            version: 1, rootId: ROOT, scope: ref(INVOICE), label: 'invoice.ts', gaps: [],
            basis: { graphVersion: 'v1', headSha: 'ann-2026-11-20', historyCommits: 3, historySince: '2026-01-10' },
        });
        expect(dossier.answers.map((a) => a.id)).toEqual([
            'who.codeowners', 'who.owner', 'who.truckFactor', 'who.lastChangedBy',
            'what.summary', 'what.routes', 'what.exports', 'what.data', 'what.terms',
            'where.system', 'where.deploy', 'where.layer', 'where.area',
            'when.trigger', 'when.schedule', 'when.trigger', 'when.trigger', 'when.changed', 'when.introduced',
            'why.decision', 'why.docs', 'why.tests', 'why.commits',
            'how.calls', 'how.calledBy', 'how.flow', 'how.externals', 'how.patterns',
        ]);
        expect(dossier.answers.every((a) => a.evidence.length > 0 && a.view)).toBe(true);
        expect(dossier.answers[0]!.id).toBe('who.codeowners');
        expect(dossier.answers[0]!.view).toMatchObject({ view: 'map', colourBy: 'owner' });
    });

    it('records the first unmet need as the gap', async () => {
        const graph = graphOf([file('a.ts')]);
        const dossier = await buildDossier(scopeIn(graph, 'a.ts'), { graph }, { facets: ['who', 'why'] });
        expect(dossier.gaps).toEqual([{ facet: 'who', reason: 'no-history' }, { facet: 'why', reason: 'no-text' }]);
    });

    it('reports a throwing row, and rejects when nobody listens', async () => {
        const boom: DossierExtractor = { id: 'who.boom', facet: 'who', needs: [], extract: () => { throw new Error('boom'); } };
        const i = inputs();
        const onError = vi.fn();
        const dossier = await buildDossier(scopeIn(i.graph), i, { facets: ['who'], extractors: [boom], onError });
        expect(onError).toHaveBeenCalledOnce();
        expect(dossier.gaps).toEqual([{ facet: 'who', reason: 'not-found' }]);
        await expect(buildDossier(scopeIn(i.graph), i, { extractors: [boom] })).rejects.toThrow('boom');
    });
});
