import { CODE_BADGES } from '../../../codeNodes.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, badgeItems, itemEvidence, topJoined } from '../support.js';

export const externalsExtractor: DossierExtractor = {
    id: 'how.externals', facet: 'how', needs: [],
    extract(scope, { graph }) {
        const services = badgeItems(scope, graph, CODE_BADGES.externals, ',');
        return answer({
            facet: 'how', id: 'how.externals', weight: 0.7,
            params: { services: topJoined([...services.keys()]) }, evidence: itemEvidence('external', services),
        });
    },
};
