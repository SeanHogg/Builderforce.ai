import { isAdrCandidate, isAdrPath, parseAdr } from '../../algorithms/adr.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, docsLinking, NONE } from '../support.js';

const MAX_RECORDS_READ = 5;

export const decisionExtractor: DossierExtractor = {
    id: 'why.decision', facet: 'why', needs: ['text'],
    async extract(scope, { graph, readText }) {
        const candidates = docsLinking(scope, graph).filter(isAdrCandidate).slice(0, MAX_RECORDS_READ);
        const records = await Promise.all(candidates.map(async (path) => {
            const text = await readText?.(path);
            const adr = text !== undefined && isAdrPath(path, text) ? parseAdr(text) : undefined;
            return adr ? { path, adr } : undefined;
        }));
        return records.flatMap((record) => (record ? answer({
            facet: 'why', id: 'why.decision', basis: 'declared', weight: 1,
            params: { title: record.adr.title, status: record.adr.status ?? NONE },
            evidence: [{ source: 'adr', ref: record.path, excerpt: record.adr.decision ?? record.adr.title }],
        }) : []));
    },
};
