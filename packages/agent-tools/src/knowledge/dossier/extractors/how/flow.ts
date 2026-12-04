import { traceGraph, type NodeRef } from '@seanhogg/builderforce-memory/knowledge';
import type { DossierExtractor } from '../../inputs.js';
import { answer, graphIndexOf, MAX_LISTED, RELIANCE_KINDS, topJoined } from '../support.js';

export const flowExtractor: DossierExtractor = {
    id: 'how.flow', facet: 'how', needs: [],
    extract(scope, { graph }) {
        const index = graphIndexOf(graph);
        if (!index.byRef.has(scope.ref)) return [];
        const steps = traceGraph(graph, scope.ref as NodeRef, { edgeKinds: [...RELIANCE_KINDS] }).steps.filter((s) => !s.back).slice(0, MAX_LISTED)
            .flatMap((s) => index.byRef.get(s.to) ?? []);
        return answer({
            facet: 'how', id: 'how.flow', weight: 0.8,
            params: { steps: topJoined(steps.map((n) => n.label)) },
            evidence: steps.map((n) => ({ source: 'call-graph', ref: index.pathOf(n) || n.ref, excerpt: n.label })),
            view: { title: scope.node.label, view: 'sequence', scope: scope.ref, pieces: [] },
        });
    },
};
