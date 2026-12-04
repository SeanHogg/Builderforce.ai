import { DEPLOY_BADGES, descriptorOfUnit } from '../../../deploy/deployNodes.js';
import type { DossierExtractor } from '../../inputs.js';
import { answer, deployUnitsFor, topJoined } from '../support.js';

export const deployExtractor: DossierExtractor = {
    id: 'where.deploy', facet: 'where', needs: [],
    extract(scope, { graph }) {
        const units = deployUnitsFor(scope, graph).map((u) => ({ ref: u.ref, text: `${u.label} (${u.badges?.[DEPLOY_BADGES.unitKind]})` }));
        return answer({
            facet: 'where', id: 'where.deploy', basis: 'declared', weight: 0.9,
            params: { units: topJoined(units.map((u) => u.text)) },
            evidence: units.map((u) => ({ source: 'deploy', ref: descriptorOfUnit(u.ref) ?? u.ref, excerpt: u.text })),
        });
    },
};
