import { DEPLOY_BADGES, descriptorOfUnit } from '../../../deploy/deployNodes.js';
import type { DossierExtractor } from '../../inputs.js';
import type { DossierEvidence } from '../../model.js';
import { answer, deployUnitsFor, topJoined } from '../support.js';

export const scheduleExtractor: DossierExtractor = {
    id: 'when.schedule', facet: 'when', needs: [],
    extract(scope, { graph }) {
        const evidence = deployUnitsFor(scope, graph).flatMap((unit) => String(unit.badges?.[DEPLOY_BADGES.cron] ?? '')
            .split(';').filter(Boolean)
            .map((cron): DossierEvidence => ({ source: 'schedule', ref: descriptorOfUnit(unit.ref) ?? unit.ref, excerpt: cron })));
        return answer({
            facet: 'when', id: 'when.schedule', basis: 'declared', weight: 0.95,
            params: { schedule: topJoined([...new Set(evidence.map((e) => e.excerpt!))]) }, evidence,
        });
    },
};
