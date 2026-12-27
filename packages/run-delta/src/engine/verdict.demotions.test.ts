import { expect, it } from 'vitest';
import type { DeltaFinding } from '../contract.js';
import { dimensionVerdict } from './verdict.js';

const finding = (lineage: DeltaFinding['lineage'], ruleId = 'review'): DeltaFinding => ({
    identity: { id: ruleId, anchor: ruleId, anchorKind: 'file', members: ['src/a.ts'] },
    dimension: 'security', ruleId, ruleVersion: 1, severity: 'error', lineage,
    confidence: 'heuristic', params: {}, evidence: [],
});

function evaluate(...findings: DeltaFinding[]) {
    return dimensionVerdict({
        id: 'security', ran: 1, failed: [], notComparable: [], metrics: [], findings,
        metricsNotComparable: new Set(), integrityRules: new Set(['integrity']), blockingRules: new Set(['blocking']),
    });
}

it('regression: only introduced demotions contribute to the warning threshold', () => {
    expect(evaluate(finding('introduced'), finding('changed'))).toEqual({ verdict: 'same', reasons: ['heuristic'] });
    expect(evaluate(finding('introduced'), finding('introduced', 'other'))).toEqual({ verdict: 'worse', reasons: ['heuristic'] });
});

it('retains blocking, integrity and corroborated errors', () => {
    for (const rule of ['blocking', 'integrity']) {
        expect(evaluate(finding('introduced', rule))).toEqual({ verdict: 'worse', reasons: ['heuristic'] });
    }
    expect(evaluate(finding('introduced'), { ...finding('changed', 'confirmed'), confidence: 'measured' }))
        .toEqual({ verdict: 'worse', reasons: [] });
});
