import { baseOf } from '../../../systemPaths.js';
import { glossaryOf } from '../../algorithms/glossary.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, graphIndexOf, pathEvidence, scopeFiles, scopeSymbols, topJoined } from '../support.js';

const stem = (path: string): string => baseOf(path).replace(/\.[^.]+$/, '');

export const termsExtractor: DossierExtractor = {
    id: 'what.terms', facet: 'what', needs: [],
    extract(scope, { graph }) {
        const index = graphIndexOf(graph);
        const symbols = scopeSymbols(scope, graph);
        // A graph with no symbol nodes speaks through its file names.
        const [scopeNames, allNames] = symbols.length > 0
            ? [symbols.map((s) => s.label), graph.nodes.filter((n) => n.kind === 'symbol').map((n) => n.label)]
            : [scope.paths.map(stem), index.files.map((f) => stem(index.pathOf(f)))];
        const terms = glossaryOf(scopeNames, allNames);
        return answer({
            facet: 'what', id: 'what.terms', weight: 0.3,
            params: { terms: topJoined(terms) },
            evidence: terms.length > 0 ? pathEvidence('glossary', scopeFiles(scope, graph), graph) : [],
        });
    },
};
