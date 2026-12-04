import { DEPLOY_BADGES, DEPLOY_TYPES } from '../../../deploy/deployNodes.js';
import { baseOf } from '../../../systemPaths.js';
import type { DossierExtractor } from '../../inputs.js';
import type { DossierEvidence } from '../../model.js';
import { answer, endsOf, graphIndexOf, scopeRefs, topJoined } from '../support.js';

const SCHEMA_FILE = /\.(sql|prisma|graphql)$|(^|\/)schema[./]/i;
const DEPLOY_NODE_TYPES: ReadonlySet<unknown> = new Set(Object.values(DEPLOY_TYPES));

export const dataExtractor: DossierExtractor = {
    id: 'what.data', facet: 'what', needs: [],
    extract(scope, { graph }) {
        const index = graphIndexOf(graph);
        const found = new Map<string, DossierEvidence>();
        for (const ref of scopeRefs(scope, graph)) {
            for (const end of endsOf(index, ref)) {
                const node = index.byRef.get(end);
                if (node?.kind !== 'entity' || DEPLOY_NODE_TYPES.has(node.badges?.[DEPLOY_BADGES.type])) continue;
                found.set(node.label, { source: 'schema', ref: node.ref, excerpt: node.label });
            }
        }
        for (const path of scope.paths.filter((p) => SCHEMA_FILE.test(p))) found.set(baseOf(path), { source: 'schema', ref: path });
        return answer({
            facet: 'what', id: 'what.data', weight: 0.7,
            params: { entities: topJoined([...found.keys()]) }, evidence: [...found.values()],
        });
    },
};
