import { authorIdOf, touching } from '../../algorithms/commitSet.js';
import { truckFactor } from '../../algorithms/truckFactor.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, commitEvidence, topJoined } from '../support.js';

export const truckFactorExtractor: DossierExtractor = {
    id: 'who.truckFactor', facet: 'who', needs: ['history'],
    extract(scope, { history = [] }) {
        const { count, people } = truckFactor(history, scope.paths);
        if (count === 0) return [];
        const touched = touching(history, scope.paths);
        const evidence = people.flatMap((name) => touched.filter((c) => (c.author?.name || authorIdOf(c)) === name).slice(0, 1)).map(commitEvidence);
        return answer({ facet: 'who', id: 'who.truckFactor', weight: 0.6, params: { count, people: topJoined(people) }, evidence });
    },
};
