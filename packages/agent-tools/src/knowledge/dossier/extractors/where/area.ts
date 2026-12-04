import { pathOfRef } from '@seanhogg/builderforce-memory/knowledge';
import type { DossierExtractor } from '../../inputs.js';
import { answer, endsOf, graphIndexOf, majority, NONE, pathEvidence, scopeFiles, topJoined } from '../support.js';

const NEIGHBOURS = 3;
const areaName = (ref: string): string => pathOfRef(ref) ?? ref;

export const areaExtractor: DossierExtractor = {
    id: 'where.area', facet: 'where', needs: [],
    extract(scope, { graph }) {
        const found = majority(scope, graph, (f) => f.area);
        if (!found) return [];
        const index = graphIndexOf(graph);
        const links = new Map<string, number>();
        for (const file of scopeFiles(scope, graph)) {
            for (const end of endsOf(index, file.ref)) {
                const area = index.byRef.get(end)?.area;
                if (area && area !== found.value) links.set(area, (links.get(area) ?? 0) + 1);
            }
        }
        const neighbours = [...links].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, NEIGHBOURS).map(([a]) => areaName(a));
        return answer({
            facet: 'where', id: 'where.area', weight: 0.7,
            params: { area: areaName(found.value), neighbours: topJoined(neighbours) || NONE },
            evidence: pathEvidence('community', found.files, graph),
        });
    },
};
