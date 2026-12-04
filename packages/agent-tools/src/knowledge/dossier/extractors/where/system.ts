import type { DossierExtractor } from '../../inputs.js';
import { answer, majority, pathEvidence, scopeFiles } from '../support.js';

export const systemExtractor: DossierExtractor = {
    id: 'where.system', facet: 'where', needs: [],
    extract(scope, { graph }) {
        const found = majority(scope, graph, (f) => f.app || f.system || graph.scope.rootId);
        return answer({
            facet: 'where', id: 'where.system', weight: 1,
            params: { system: found?.value ?? graph.scope.rootId },
            evidence: pathEvidence('system', found?.files ?? scopeFiles(scope, graph), graph),
        });
    },
};
