import { CODE_BADGES } from '../../../codeNodes.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, badgeItems, itemEvidence, topJoined } from '../support.js';

export const codeownersExtractor: DossierExtractor = {
    id: 'who.codeowners', facet: 'who', needs: [],
    extract(scope, { graph }) {
        const owners = badgeItems(scope, graph, CODE_BADGES.owner, ';');
        return answer({
            facet: 'who', id: 'who.codeowners', basis: 'declared', weight: 1,
            params: { owners: topJoined([...owners.keys()]) },
            evidence: itemEvidence('codeowners', owners),
        });
    },
};
