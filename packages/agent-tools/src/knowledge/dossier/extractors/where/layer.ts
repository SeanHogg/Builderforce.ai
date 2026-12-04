import type { DossierExtractor } from '../../inputs.js';
import { answer, majority, pathEvidence } from '../support.js';

export const layerExtractor: DossierExtractor = {
    id: 'where.layer', facet: 'where', needs: [],
    extract(scope, { graph }) {
        const found = majority(scope, graph, (f) => f.partition);
        if (!found) return [];
        return answer({
            facet: 'where', id: 'where.layer', weight: 0.8,
            params: { layer: found.value }, evidence: pathEvidence('layer', found.files, graph),
        });
    },
};
