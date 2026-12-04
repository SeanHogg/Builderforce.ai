import { CODE_BADGES } from '../../../codeNodes.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, badgeItems, itemEvidence, topJoined } from '../support.js';

export const patternsExtractor: DossierExtractor = {
    id: 'how.patterns', facet: 'how', needs: [],
    extract(scope, { graph }) {
        const patterns = badgeItems(scope, graph, CODE_BADGES.patterns, ',');
        const concurrency = badgeItems(scope, graph, CODE_BADGES.concurrency, ',');
        return answer({
            facet: 'how', id: 'how.patterns', weight: 0.5,
            params: { patterns: topJoined([...patterns.keys(), ...concurrency.keys()]) },
            evidence: [...itemEvidence('pattern', patterns), ...itemEvidence('concurrency', concurrency)],
        });
    },
};
