import { parseCommitSubject } from '../../algorithms/commitIntent.js';
import { touching } from '../../algorithms/commitSet.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, commitEvidence, NONE, topJoined } from '../support.js';

export const commitsExtractor: DossierExtractor = {
    id: 'why.commits', facet: 'why', needs: ['history'],
    extract(scope, { history = [] }) {
        const told = touching(history, scope.paths)
            .map((commit) => ({ commit, intent: parseCommitSubject(commit.subject ?? '') }))
            .filter(({ intent }) => intent.type === 'feat' || intent.isFix || intent.tickets.length > 0);
        const tickets = [...new Set(told.flatMap((t) => t.intent.tickets))];
        return answer({
            facet: 'why', id: 'why.commits', weight: 0.6,
            params: {
                feat: told.filter((t) => t.intent.type === 'feat').length,
                fix: told.filter((t) => t.intent.isFix).length,
                tickets: topJoined(tickets) || NONE,
            },
            evidence: told.map((t) => ({ ...commitEvidence(t.commit), source: 'commit' })),
        });
    },
};
