import { docCommentAbove, leadingDocComment } from '../../algorithms/docComment.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, graphIndexOf, scopeFiles } from '../support.js';

export const summaryExtractor: DossierExtractor = {
    id: 'what.summary', facet: 'what', needs: ['text'],
    async extract(scope, { graph, readText }) {
        const symbol = scope.node.kind === 'symbol';
        const top = scopeFiles(scope, graph)[0];
        const path = symbol ? scope.paths[0] : top ? graphIndexOf(graph).pathOf(top) : undefined;
        const text = path ? await readText?.(path) : undefined;
        if (!path || text === undefined) return [];
        const line = Number(scope.node.badges?.line);
        const comment = !symbol ? leadingDocComment(text, path) : line > 0 ? docCommentAbove(text, line) : undefined;
        if (!comment) return [];
        return answer({
            facet: 'what', id: 'what.summary', basis: 'declared', weight: 1, params: { text: comment },
            evidence: [{ source: 'doc-comment', ref: path, ...(symbol ? { line } : {}), excerpt: comment }],
        });
    },
};
