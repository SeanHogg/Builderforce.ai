import { codeAge } from '../../algorithms/codeAge.js';
import { touching } from '../../algorithms/commitSet.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, commitEvidence, isoDay } from '../support.js';

export const changedExtractor: DossierExtractor = {
    id: 'when.changed', facet: 'when', needs: ['history'],
    extract(scope, { history = [], now }) {
        const { last, recent, stability } = codeAge(history, scope.paths, now);
        if (!last) return [];
        return answer({
            facet: 'when', id: 'when.changed', weight: 0.7,
            params: { date: isoDay(last.at), count: recent, stability },
            evidence: touching(history, scope.paths).map(commitEvidence),
        });
    },
};
