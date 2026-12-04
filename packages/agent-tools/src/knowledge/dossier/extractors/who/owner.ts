import { authorIdOf, touching } from '../../algorithms/commitSet.js';
import { ownershipOf } from '../../algorithms/ownership.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, commitEvidence } from '../support.js';

const NEWEST_SHOWN = 3;

export const ownerExtractor: DossierExtractor = {
    id: 'who.owner', facet: 'who', needs: ['history'],
    extract(scope, { history = [] }) {
        const { authors, majors } = ownershipOf(history, scope.paths);
        const top = authors[0];
        if (!top) return [];
        return answer({
            facet: 'who', id: 'who.owner', weight: 0.8,
            params: { name: top.name, share: Math.round(top.share * 100), majors },
            evidence: touching(history, scope.paths).filter((c) => authorIdOf(c) === top.id).slice(0, NEWEST_SHOWN).map(commitEvidence),
        });
    },
};
