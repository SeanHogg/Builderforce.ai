import { codeAge } from '../../algorithms/codeAge.js';
import { touching } from '../../algorithms/commitSet.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, commitEvidence, isoDay } from '../support.js';

export const lastChangedByExtractor: DossierExtractor = {
    id: 'who.lastChangedBy', facet: 'who', needs: ['history'],
    extract(scope, { history = [], now }) {
        const { last } = codeAge(history, scope.paths, now);
        if (!last?.name) return [];
        return answer({
            facet: 'who', id: 'who.lastChangedBy', weight: 0.5,
            params: { name: last.name, date: isoDay(last.at) },
            evidence: touching(history, scope.paths).slice(0, 1).map(commitEvidence),
        });
    },
};
