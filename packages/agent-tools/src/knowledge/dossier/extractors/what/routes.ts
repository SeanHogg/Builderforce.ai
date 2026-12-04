import { CODE_BADGES } from '../../../codeNodes.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, badgeItems, itemEvidence, topJoined } from '../support.js';

export const routesExtractor: DossierExtractor = {
    id: 'what.routes', facet: 'what', needs: [],
    extract(scope, { graph }) {
        const routes = badgeItems(scope, graph, CODE_BADGES.routes, ';');
        return answer({
            facet: 'what', id: 'what.routes', weight: 0.9,
            params: { routes: topJoined([...routes.keys()]), count: routes.size },
            evidence: itemEvidence('route', routes),
        });
    },
};
