import { codeAge } from '../../algorithms/codeAge.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, isoDay } from '../support.js';

export const introducedExtractor: DossierExtractor = {
    id: 'when.introduced', facet: 'when', needs: ['history'],
    extract(scope, { history = [], now }) {
        const { introduced } = codeAge(history, scope.paths, now);
        if (!introduced) return [];
        return answer({
            facet: 'when', id: 'when.introduced', weight: 0.6,
            params: { date: isoDay(introduced.at), bounded: introduced.bounded },
            evidence: [{ source: 'git', ref: introduced.sha ?? introduced.at, at: introduced.at }],
        });
    },
};
